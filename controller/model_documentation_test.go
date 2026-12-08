package controller

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

func TestModelDocumentationDatabaseMatrix(t *testing.T) {
	for _, kind := range []string{"sqlite", "mysql", "postgres"} {
		t.Run(kind, func(t *testing.T) {
			dsn := os.Getenv("TEST_" + strings.ToUpper(kind) + "_DSN")
			if kind != "sqlite" && dsn == "" {
				t.Skip("database DSN not configured")
			}
			db, _ := newAuditTestDatabase(t, kind, dsn)
			databaseName := db.Migrator().CurrentDatabase()
			previous := model.DB
			model.DB = db
			t.Cleanup(func() {
				model.DB = previous
				connection, err := db.DB()
				require.NoError(t, err)
				require.NoError(t, connection.Close())
				if kind == "sqlite" {
					return
				}
				name := databaseName
				var driver gorm.Dialector = mysql.Open(dsn)
				if kind == "postgres" {
					driver = postgres.Open(dsn)
				}
				admin, err := gorm.Open(driver, &gorm.Config{})
				require.NoError(t, err)
				require.True(t, strings.HasPrefix(name, "newapi_audit_"))
				require.NoError(t, admin.Exec("DROP DATABASE "+name).Error)
				connection, err = admin.DB()
				require.NoError(t, err)
				require.NoError(t, connection.Close())
			})
			// Existing options schema; no new table or migration is introduced.
			require.NoError(t, db.AutoMigrate(&model.Option{}))
			var version string
			versionQuery := "SELECT version()"
			if kind == "sqlite" {
				versionQuery = "SELECT sqlite_version()"
			}
			require.NoError(t, db.Raw(versionQuery).Scan(&version).Error)
			t.Logf("database version: %s", version)
			require.NoError(t, db.Create(&model.Option{Key: "UnrelatedOption", Value: "Unchanged"}).Error)
			content, err := model.GetModelDocumentation()
			require.NoError(t, err)
			assert.Contains(t, content, "# Aladdin API 接口文档")
			assert.Contains(t, content, "https://aladdinapi.top/v1")
			// Reading the initial guide must not create an option or overwrite data.
			var initialCount int64
			require.NoError(t, db.Model(&model.Option{}).Count(&initialCount).Error)
			assert.EqualValues(t, 1, initialCount)
			require.NoError(t, model.SaveModelDocumentation("# 接口文档\n\n## 图片\n统一说明"))
			content, err = model.GetModelDocumentation()
			require.NoError(t, err)
			assert.Equal(t, "# 接口文档\n\n## 图片\n统一说明", content)
			require.NoError(t, model.SaveModelDocumentation(strings.Repeat("文", 80000)))
			content, err = model.GetModelDocumentation()
			require.NoError(t, err)
			assert.Equal(t, strings.Repeat("文", 80000), content)
			require.NoError(t, model.SaveModelDocumentation(""))
			content, err = model.GetModelDocumentation()
			require.NoError(t, err)
			assert.Empty(t, content)
			var unrelated model.Option
			require.NoError(t, db.Where(&model.Option{Key: "UnrelatedOption"}).Take(&unrelated).Error)
			assert.Equal(t, "Unchanged", unrelated.Value)
			var count int64
			require.NoError(t, db.Model(&model.Option{}).Count(&count).Error)
			assert.EqualValues(t, 2, count)

		})
	}
}

func TestModelDocumentationAccessAndValidation(t *testing.T) {
	user, token := setupAccessTokenAudit(t)
	require.NoError(t, model.DB.AutoMigrate(&model.Option{}))
	previousOptions := common.OptionMap
	common.OptionMap = map[string]string{}
	t.Cleanup(func() { common.OptionMap = previousOptions })
	router := gin.New()
	router.GET("/api/model-documentation", middleware.HeaderNavModuleAuth("pricing"), GetModelDocumentation)
	router.PUT("/api/model-documentation", middleware.AdminAuth(), UpdateModelDocumentation)
	request := func(method, path, credential string, body any) *httptest.ResponseRecorder {
		encoded, err := common.Marshal(body)
		require.NoError(t, err)
		req := httptest.NewRequest(method, path, bytes.NewReader(encoded))
		req.Header.Set("Content-Type", "application/json")
		if credential != "" {
			req.Header.Set("Authorization", "Bearer "+credential)
		}
		response := httptest.NewRecorder()
		router.ServeHTTP(response, req)
		return response
	}
	payload := map[string]any{"content": "# Custom API instructions"}
	path := "/api/model-documentation"
	initial := request("GET", path, "", nil)
	assert.Equal(t, http.StatusOK, initial.Code)
	assert.Contains(t, initial.Body.String(), "https://aladdinapi.top/v1")
	assert.Equal(t, http.StatusUnauthorized, request("PUT", path, "", payload).Code)
	regularToken := "documentation-reader-token"
	reader := model.User{Username: "docs-reader", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, AccessToken: &regularToken, AffCode: "docs-reader"}
	require.NoError(t, model.DB.Create(&reader).Error)
	assert.Equal(t, http.StatusForbidden, request("PUT", path, regularToken, payload).Code)
	assert.Equal(t, http.StatusOK, request("PUT", path, token, payload).Code)
	response := request("GET", path, "", nil)
	assert.Equal(t, http.StatusOK, response.Code)
	assert.Contains(t, response.Body.String(), "Custom API instructions")
	for _, name := range []string{"image-model", "video-model"} {
		shared := request("GET", path+"?model="+name, "", nil)
		assert.Equal(t, response.Body.String(), shared.Body.String())
	}
	for _, invalid := range []any{
		map[string]any{"content": nil},
		map[string]any{},
		map[string]any{"content": strings.Repeat("x", 256*1024+1)},
	} {
		assert.Equal(t, http.StatusBadRequest, request("PUT", path, token, invalid).Code)
	}
	content, err := model.GetModelDocumentation()
	require.NoError(t, err)
	assert.Equal(t, "# Custom API instructions", content)
	assert.Equal(t, http.StatusOK, request("GET", path, "", nil).Code)
	common.OptionMap["HeaderNavModules"] = `{"pricing":{"enabled":true,"requireAuth":true}}`
	assert.Equal(t, http.StatusUnauthorized, request("GET", path+"?model=vendor/model", "", nil).Code)
	assert.Equal(t, http.StatusOK, request("GET", path+"?model=vendor/model", regularToken, nil).Code)
	common.OptionMap["HeaderNavModules"] = `{"pricing":false}`
	assert.Equal(t, http.StatusForbidden, request("GET", path+"?model=vendor/model", "", nil).Code)
	now := time.Now().Unix()
	session := &model.UserSession{SID: "docs-expired", UserID: user.Id, Version: 1, UserAuthVersion: 1, Status: model.UserSessionStatusActive, RefreshHash: "docs-refresh", ExpiresAt: now + 3600}
	require.NoError(t, model.CreateUserSession(session))
	jwt, _, err := service.IssueAccessToken(service.AuthIdentity{UserID: user.Id, SessionID: session.SID, UserAuthVersion: 1, SessionVersion: 1})
	require.NoError(t, err)
	assert.Equal(t, http.StatusOK, request("PUT", path, jwt, payload).Code)
	require.NoError(t, model.DB.Model(session).Update("expires_at", now-1).Error)
	assert.Equal(t, http.StatusUnauthorized, request("PUT", path, jwt, payload).Code)
	common.OptionMap["HeaderNavModules"] = ""
	require.NoError(t, model.DB.Migrator().DropTable(&model.Option{}))
	assert.Equal(t, http.StatusInternalServerError, request("GET", path+"?model=vendor/model", "", nil).Code)
	assert.Equal(t, http.StatusInternalServerError, request("PUT", path, token, payload).Code)
}
