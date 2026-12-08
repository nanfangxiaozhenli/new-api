package router

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"testing/fstest"

	"github.com/QuantumNous/new-api/common"
	"github.com/alicebob/miniredis/v2"
	"github.com/gin-gonic/gin"
	"github.com/go-redis/redis/v8"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestSessionRefreshDoesNotConsumeLoginAttempts(t *testing.T) {
	previousRedis, previousClient := common.RedisEnabled, common.RDB
	previousEnabled, previousLimit := common.CriticalRateLimitEnable, common.CriticalRateLimitNum
	t.Cleanup(func() {
		common.RedisEnabled, common.RDB = previousRedis, previousClient
		common.CriticalRateLimitEnable, common.CriticalRateLimitNum = previousEnabled, previousLimit
	})
	common.CriticalRateLimitEnable, common.CriticalRateLimitNum = true, 1

	for _, backend := range []string{"memory", "redis"} {
		t.Run(backend, func(t *testing.T) {
			common.RedisEnabled = backend == "redis"
			if common.RedisEnabled {
				server := miniredis.RunT(t)
				client := redis.NewClient(&redis.Options{Addr: server.Addr()})
				t.Cleanup(func() { _ = client.Close() })
				common.RDB = client
			}
			engine := gin.New()
			SetApiRouter(engine)
			for _, tc := range []struct {
				path string
				want int
			}{
				{"/api/user/auth/refresh", http.StatusUnauthorized},
				{"/api/user/auth/refresh", http.StatusTooManyRequests},
				{"/api/user/login", http.StatusOK}, // Empty credentials reach the login handler.
				{"/api/user/login", http.StatusTooManyRequests},
			} {
				request := httptest.NewRequest(http.MethodPost, tc.path, nil)
				request.RemoteAddr = "192.0.2.232:12345"
				request.Header.Set("Origin", "http://"+request.Host)
				response := httptest.NewRecorder()
				engine.ServeHTTP(response, request)
				require.Equal(t, tc.want, response.Code, tc.path)
				if tc.want == http.StatusTooManyRequests {
					assert.NotEmpty(t, response.Header().Get("Retry-After"))
				} else {
					assert.Contains(t, response.Body.String(), `"success":false`)
				}
			}
		})
	}
}

func TestWebAssetsDoNotConsumePageRateLimit(t *testing.T) {
	previousRedisEnabled, previousRDB := common.RedisEnabled, common.RDB
	previousEnabled := common.GlobalWebRateLimitEnable
	previousNum, previousDuration := common.GlobalWebRateLimitNum, common.GlobalWebRateLimitDuration
	t.Cleanup(func() {
		common.RedisEnabled, common.RDB = previousRedisEnabled, previousRDB
		common.GlobalWebRateLimitEnable = previousEnabled
		common.GlobalWebRateLimitNum, common.GlobalWebRateLimitDuration = previousNum, previousDuration
	})
	common.GlobalWebRateLimitEnable = true
	common.GlobalWebRateLimitNum, common.GlobalWebRateLimitDuration = 2, 180

	for _, useRedis := range []bool{false, true} {
		name := "memory"
		if useRedis {
			name = "redis"
		}
		t.Run(name, func(t *testing.T) {
			common.RedisEnabled = useRedis
			if useRedis {
				server := miniredis.RunT(t)
				client := redis.NewClient(&redis.Options{Addr: server.Addr()})
				require.NoError(t, client.Ping(context.Background()).Err())
				t.Cleanup(func() { _ = client.Close() })
				common.RDB = client
			}

			assets := WebAssets{
				BuildFS: fstest.MapFS{
					"web/dist/static/js/async/channel.js": {Data: []byte("console.log('channel')")},
					"web/dist/static/css/index.css":       {Data: []byte("body { margin: 0 }")},
					"web/dist/favicon.ico":                {Data: []byte("icon")},
				},
				IndexPage: []byte("dashboard"),
			}
			engine := gin.New()
			require.NoError(t, engine.SetTrustedProxies(nil))
			SetWebRouter(engine, assets, func(c *gin.Context) { c.Next() })

			for _, tc := range []struct {
				name, method, path, body string
				status                   int
				asset                    bool
			}{
				{"initial page", "GET", "/console/channel", "dashboard", http.StatusOK, false},
				{"script", "GET", "/static/js/async/channel.js", "console.log('channel')", http.StatusOK, true},
				{"stylesheet", "GET", "/static/css/index.css?v=1", "body { margin: 0 }", http.StatusOK, true},
				{"icon", "GET", "/favicon.ico", "icon", http.StatusOK, true},
				{"pricing refresh", "GET", "/pricing", "dashboard", http.StatusOK, false},
				{"page limit still enforced", "GET", "/pricing", "", http.StatusTooManyRequests, false},
				{"script after page limit", "GET", "/static/js/async/channel.js", "console.log('channel')", http.StatusOK, true},
				{"asset HEAD after page limit", "HEAD", "/static/css/index.css", "", http.StatusOK, true},
				{"missing asset cannot bypass limit", "GET", "/static/js/missing.js", "", http.StatusTooManyRequests, false},
			} {
				t.Run(tc.name, func(t *testing.T) {
					request := httptest.NewRequest(tc.method, tc.path, nil)
					request.RemoteAddr = "192.0.2.231:12345"
					response := httptest.NewRecorder()
					engine.ServeHTTP(response, request)
					require.Equal(t, tc.status, response.Code)
					assert.Equal(t, tc.body, response.Body.String())
					if tc.asset {
						assert.Equal(t, "max-age=604800", response.Header().Get("Cache-Control"))
						assert.Empty(t, response.Header().Get("Retry-After"))
					} else if tc.status == http.StatusTooManyRequests {
						assert.Equal(t, "180", response.Header().Get("Retry-After"))
						assert.Contains(t, response.Header().Get("Cache-Control"), "no-store")
					} else {
						assert.Equal(t, "no-cache", response.Header().Get("Cache-Control"))
					}
				})
			}
		})
	}
}
