# Aladdin API 接口文档

通过一套 API Key 接入图片生成、图片编辑和视频生成。图片接口直接返回生成结果；视频接口先返回任务 ID，再查询状态并下载成片。

| 接入信息 | 地址 |
| --- | --- |
| 官网与控制台 | [https://aladdinapi.top/](https://aladdinapi.top/) |
| API 服务地址 | `https://aladdinapi.top` |
| OpenAI 兼容客户端 Base URL | `https://aladdinapi.top/v1` |
| 模型广场 | [模型广场](https://aladdinapi.top/pricing) |

可用模型及能力以当前 API Key 的查询结果和模型广场实时说明为准。下文请求和响应均为格式示例；`YOUR_IMAGE_MODEL`、`YOUR_VIDEO_MODEL` 是占位符，调用前请替换为具有对应接口能力的实际模型 ID。示例尺寸也需按目标模型支持的规格调整。

## 1. 协议总览

| 用途 | 方法 | 路径 | 请求格式 |
| --- | --- | --- | --- |
| 查询当前令牌可用模型 | GET | `/v1/models` | 无请求体 |
| 文本生成图片 | POST | `/v1/images/generations` | JSON |
| 参考图编辑 | POST | `/v1/images/edits` | multipart；JSON 支持取决于模型和渠道 |
| 创建视频任务 | POST | `/v1/videos` | JSON；文件上传支持取决于模型和渠道 |
| 查询视频任务 | GET | `/v1/videos/{task_id}` | 无请求体 |
| 下载视频 | GET | `/v1/videos/{task_id}/content` | 无请求体 |

以上为统一接入路径，具体模型只支持其中适用的接口。首次接入建议先查询模型，再使用最小参数完成一次调用。

使用 cURL 时填写完整地址；使用会自动拼接 `/images/generations` 等路径的客户端时，Base URL 填写 `https://aladdinapi.top/v1`，避免重复拼接 `/v1`。

## 2. API Key 与鉴权

登录控制台，在令牌管理中创建 API Key，并确认令牌的可用额度、有效期和模型权限。

所有 `/v1` 请求均携带以下请求头：

```http
Authorization: Bearer YOUR_API_KEY
```

JSON 请求还需设置 `Content-Type: application/json`。上传文件时由客户端生成 multipart boundary，不要手动添加一个缺少 boundary 的 Content-Type。

以下命令在本地终端运行。将占位内容替换为自己的 API Key；后续 cURL 示例复用这两个环境变量。

```bash
export ALADDIN_BASE_URL='https://aladdinapi.top'
export ALADDIN_API_KEY='YOUR_API_KEY'
```

### 最小连通性检查

```bash
curl --fail-with-body --silent --show-error \
  "$ALADDIN_BASE_URL/v1/models" \
  -H "Authorization: Bearer $ALADDIN_API_KEY"
```

查询模型不会发起图片或视频生成。若返回鉴权错误，先检查是否使用完整令牌、令牌是否过期或被禁用，以及是否受到 IP 限制。

## 3. 查询可用模型

请使用当前 API Key 查询可用模型，并原样传入模型 ID，包括大小写、标点与括号。模型广场用于查看实时能力说明；公开展示的模型不一定对每个令牌开放。

### 动态查询可用模型

`GET /v1/models` 返回当前令牌可用的模型。响应结构示例：

```json
{
  "object": "list",
  "data": [
    {
      "id": "YOUR_IMAGE_MODEL",
      "object": "model",
      "created": 1626777600,
      "owned_by": "example-provider",
      "supported_endpoint_types": ["image-generation", "openai"]
    }
  ]
}
```

客户端使用 `data[].id` 作为 `model`。不要依赖 `owned_by` 推断参数能力，也不要通过 `?type=image` 或 `?type=video` 假定服务端会筛选模型。

## 4. 图片生成

### 文本生成图片

```bash
curl --fail-with-body --silent --show-error --max-time 600 \
  "$ALADDIN_BASE_URL/v1/images/generations" \
  -H "Authorization: Bearer $ALADDIN_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{
    "model": "YOUR_IMAGE_MODEL",
    "prompt": "一盏阿拉丁神灯放在深蓝色丝绒上，金色光线，精致产品摄影，无文字",
    "n": 1,
    "size": "1024x1024"
  }'
```

图片生成可能需要较长时间。示例的 600 秒是客户端等待上限，不是平台对生成耗时的承诺。请求超时后先检查消费记录或任务记录，避免直接重复提交。

### 常用参数

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `model` | string | 必填，当前令牌可用的图片模型 ID |
| `prompt` | string | 必填，描述主体、构图、风格、光线及需要保留或修改的内容 |
| `n` | integer | 生成张数；初次接入使用 `1`，批量上限按模型和渠道执行 |
| `size` | string | 输出尺寸，例如 `1024x1024`；必须符合目标模型规格 |
| `quality` | string | 可选，仅在目标渠道明确支持时传入 |
| `response_format` | string | 可选，常见为 `url` 或 `b64_json`；支持情况因模型和渠道而异 |

`size` 的像素格式、`2K` 等档位值以及 `quality` 的枚举不能跨模型直接套用。切换模型时请同时核对参数。不要默认图片接口支持 `stream: true`。

### 生成结果

接口在生成完成后返回 `data` 数组。URL 形式示例：

```json
{
  "created": 1790636400,
  "data": [
    {
      "url": "https://cdn.example.com/generated-image.png"
    }
  ]
}
```

部分模型返回 `data[].b64_json`，也可能附带 `revised_prompt`。读取结果时先判断是否存在 Base64 图片，否则读取 URL；不要假设所有模型均返回同一种格式。

- `url`：下载图片并保存到自己的存储；链接可能过期，不建议作为永久素材地址。
- `b64_json`：Base64 解码后得到图片文件，文件格式以实际返回内容为准。
- `revised_prompt`：可选的提示词调整说明，不是图片内容。

`cdn.example.com` 仅用于展示响应结构，实际下载请使用接口返回的地址。下载外部素材地址时，不要附带 Aladdin API Key。

## 5. 参考图编辑

编辑已有图片使用 `POST /v1/images/edits`。下面演示上传一张本地 PNG；运行前准备好 `reference.png`。

```bash
curl --fail-with-body --silent --show-error --max-time 600 \
  "$ALADDIN_BASE_URL/v1/images/edits" \
  -H "Authorization: Bearer $ALADDIN_API_KEY" \
  -F 'model=YOUR_IMAGE_MODEL' \
  -F 'prompt=保持主体的形状和细节，将背景改为温暖的咖啡馆，柔和自然光' \
  -F 'image=@reference.png;type=image/png' \
  -F 'n=1' \
  -F 'size=1024x1024'
```

编辑响应与图片生成相同，读取 `data[].url` 或 `data[].b64_json`。

### 多图、蒙版与公网素材

支持多图编辑的渠道可使用重复的 `image[]` 文件字段；支持局部编辑的渠道可额外上传 `mask`。文件数量、大小、格式及蒙版要求取决于模型，单图示例不代表该模型支持所有编辑功能。

部分渠道允许 JSON 中提供参考图 URL 或 Data URL，但字段名称和结构并不完全一致。接入时请确认渠道约定；不要把其他站点的 `references` 数组直接复制到当前图片接口，也不要假定在 `/images/generations` 中附带任意图片字段就会自动切换为编辑。

公网参考素材应使用可直接读取的 HTTPS 文件地址，不能是需要登录的分享页、电脑本地路径或内网 URL。

## 6. 视频生成

视频采用异步任务流程：**创建任务 → 保存任务 ID → 查询状态 → 下载视频**。创建成功只表示任务已受理。

### 创建任务

下面演示创建请求的基本结构。请将 `YOUR_VIDEO_MODEL` 替换为可用的视频模型；若该模型要求时长或尺寸，请按其实时能力说明补充：

```bash
curl --fail-with-body --silent --show-error \
  "$ALADDIN_BASE_URL/v1/videos" \
  -H "Authorization: Bearer $ALADDIN_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{
    "model": "YOUR_VIDEO_MODEL",
    "prompt": "清晨的海边，一只白色海鸟掠过水面，镜头缓慢向前推进，自然光，电影质感"
  }'
```

### 参数与参考素材

| 参数 | 说明 |
| --- | --- |
| `model` | 必填，当前令牌可用的视频模型 ID |
| `prompt` | 描述主体、动作、场景、运镜及风格 |
| `seconds` | 可选时长，单位为秒；可用值与类型按渠道要求填写 |
| `size` | 可选输出尺寸；像素尺寸与 `720p` 等档位值不能任意互换 |
| `input_reference` | 部分渠道支持的参考图字段；URL 或 multipart 文件支持依渠道而定 |
| `metadata` | 部分渠道使用的扩展参数对象，仅填写该渠道明确支持的字段 |

视频模型的时长、尺寸、首尾帧、多图、参考视频和参考音频能力可能不同。统一入口不意味着各模型共享全部参数，不要默认支持 `references`、`resolution`、`aspect_ratio` 等其他站点的扩展格式。

### 创建响应

```json
{
  "id": "task_example",
  "object": "video",
  "model": "YOUR_VIDEO_MODEL",
  "status": "queued",
  "progress": 0,
  "created_at": 1790636400
}
```

立即保存返回的 `id`，后续查询与下载均使用此 ID。任务 ID 是不透明字符串，不应解析其前缀或自行拼造。不要只依赖旧式 `task_id` 字段。

## 7. 查询状态与下载

### 查询任务

将下方占位值替换为创建接口返回的真实 `id`：

```bash
export ALADDIN_TASK_ID='REPLACE_WITH_RETURNED_ID'

curl --fail-with-body --silent --show-error \
  "$ALADDIN_BASE_URL/v1/videos/$ALADDIN_TASK_ID" \
  -H "Authorization: Bearer $ALADDIN_API_KEY"
```

| `status` | 含义 | 客户端动作 |
| --- | --- | --- |
| `queued` | 排队中 | 等待后继续查询 |
| `in_progress` | 生成中 | 等待后继续查询 |
| `completed` | 生成成功 | 下载并保存文件 |
| `failed` | 生成失败 | 停止轮询，读取错误信息 |

建议每 5 秒查询一次，并设置自己的总等待上限。查询遇到限流或临时故障时延长间隔；不要在轮询过程中反复创建新任务。`progress` 仅作展示，是否完成以 `status` 为准；遇到未知状态应保留任务 ID 并检查响应，不要直接判定成功。

完成响应示例：

```json
{
  "id": "task_example",
  "object": "video",
  "model": "YOUR_VIDEO_MODEL",
  "status": "completed",
  "progress": 100,
  "created_at": 1790636400,
  "completed_at": 1790636520
}
```

不同渠道可能附带 URL、时长等扩展信息。客户端不应要求必须出现某个渠道专有的缓存状态字段才能判定任务成功。

### 下载视频

任务达到 `completed` 后，使用相同账户的有效令牌请求下载入口：

```bash
curl --fail --silent --show-error --location \
  "$ALADDIN_BASE_URL/v1/videos/$ALADDIN_TASK_ID/content" \
  -H "Authorization: Bearer $ALADDIN_API_KEY" \
  --output generated-video.mp4
```

成功返回视频二进制内容。下载错误返回错误信息，不能把错误 JSON 当作 MP4。程序应先检查 HTTP 状态和 Content-Type，再将文件作为生成结果使用。

任务完成前不可下载。结果链接可能过期，建议完成后尽快保存；平台不承诺文档示例之外的固定素材保留时长。下载临时失败时先重试查询或下载，不要直接重建生成任务。

## 8. Python 接入示例

以下示例使用 Python 标准库，无需安装 SDK。它生成一张图片，将 Base64 结果保存为文件；若返回 URL，则输出素材地址供下载。请先设置 `ALADDIN_API_KEY` 环境变量。

```python
import base64
import json
import os
import urllib.error
import urllib.request
from pathlib import Path

payload = {
    "model": "YOUR_IMAGE_MODEL",
    "prompt": "一盏精致的金色神灯，深蓝色背景，产品摄影，无文字",
    "n": 1,
    "size": "1024x1024",
}
request = urllib.request.Request(
    "https://aladdinapi.top/v1/images/generations",
    data=json.dumps(payload).encode("utf-8"),
    headers={
        "Authorization": f"Bearer {os.environ['ALADDIN_API_KEY']}",
        "Content-Type": "application/json",
    },
    method="POST",
)

try:
    with urllib.request.urlopen(request, timeout=600) as response:
        result = json.load(response)
except urllib.error.HTTPError as error:
    print(f"HTTP {error.code}: {error.read().decode('utf-8', errors='replace')}")
    raise SystemExit(1)
except (urllib.error.URLError, TimeoutError):
    raise SystemExit("连接异常或等待超时；请先检查消费记录，避免重复提交。")

if result.get("error") or not result.get("data"):
    raise SystemExit(f"生成未返回图片：{result}")

for index, item in enumerate(result["data"], start=1):
    if item.get("b64_json"):
        # 不同模型可能返回 PNG、JPEG 或 WebP；按实际格式设置扩展名。
        output = Path(f"generated-image-{index}.bin")
        output.write_bytes(base64.b64decode(item["b64_json"], validate=True))
        print(f"已保存：{output}")
    elif item.get("url"):
        print(f"图片 {index} 下载地址：{item['url']}")
    else:
        raise SystemExit("响应条目缺少 url 或 b64_json，请保留响应并联系管理员。")
```

如果使用 OpenAI 兼容 SDK，设置 `base_url="https://aladdinapi.top/v1"`、使用本站 API Key，并显式指定目录中的模型名称。SDK 自带的默认模型不一定在本站可用。生产系统应明确配置 SDK 的自动重试行为，避免创建请求被重复提交。

## 9. 错误与重试

常见错误响应示例，字段可能因接口和渠道不同而有所差异：

```json
{
  "error": {
    "message": "具体错误原因",
    "type": "invalid_request_error",
    "code": "invalid_request"
  }
}
```

| 情况 | 排查与处理 |
| --- | --- |
| HTTP 400 | 检查模型名称、必填参数、尺寸、素材格式及渠道支持范围；修正后再提交 |
| HTTP 401 / 403 | 检查令牌、有效期、IP 限制与模型权限；余额或令牌额度问题按具体错误处理 |
| HTTP 404 | 检查域名、路径和任务 ID，并确认任务属于当前账户 |
| HTTP 429 | 降低并发和请求频率；若响应含 `Retry-After`，按其提示等待 |
| HTTP 5xx / 连接超时 | 查询与下载可退避重试；生成请求可能已被受理，先核对任务和消费记录 |
| 视频 `status=failed` | HTTP 成功不代表生成成功；读取任务 `error`，停止轮询并排查原因 |
| 模型不可用或没有可用渠道 | 重新查询 `/v1/models`，检查令牌权限、模型限制与渠道当前状态 |

### 重试原则

1. 查询和下载失败时可逐步增加等待间隔，例如 5、10、20 秒，并设置重试上限。
2. 创建图片或视频的 POST 请求没有统一的重复提交去重承诺。相同请求再次提交可能创建新的生成任务并产生费用。
3. 已获得任务 ID 时，优先继续查询原任务。未获得 ID 但发生超时时，先检查控制台记录，再决定是否重试。
4. 参数错误、权限错误以及不支持的素材类型，应修正原因后再尝试，不能靠无限重试解决。

向管理员反馈问题时提供模型 ID、接口路径、请求时间、HTTP 状态、任务 ID 和脱敏后的错误信息。不要发送完整 API Key。

## 10. 接入与生产建议

- API Key 放在自己的服务端环境变量或密钥管理服务中，不要嵌入网页前端、移动端安装包或公开代码仓库。
- 图片与视频可使用独立令牌，分别设置额度和模型限制。先确认权限，再排查参数。
- 参考素材使用合法可访问的文件地址；需要登录、限时过短或带防盗链的地址可能导致读取失败。
- 生成完成后保存素材与任务 ID，避免长期依赖临时 URL。记录错误时对凭据、用户素材及敏感提示词脱敏。
- 从其他平台迁移时，替换服务地址、API Key 和模型名称，并逐项核对扩展字段。其他站点的素材保留时长和参考素材协议不自动适用于 Aladdin API。

Aladdin API 基于 new-api 提供统一接入。本文聚焦本站的图片与视频使用方式，模型和渠道能力以当前服务配置为准。
