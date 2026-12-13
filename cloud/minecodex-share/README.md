# CodexPage 云端分享服务（MineCodex 4.0.0）

让 CodexPage 码（`CP-` 开头的短码）带上作品里的图片和视频，对方粘贴码就能一次导入。服务是一个 Cloudflare Worker 加一个 R2 存储桶，代码在 `src/worker.mjs`，配置在 `wrangler.toml`。方案和用户决定见 `docs/minecodex/cloud-share-plan.md`。

## 已经完成（不需要账号）

- 服务端：上传需要钥匙，下载不需要。每个文件分成 2 MiB 的片段，逐片校验 SHA-256。同一个文件只存一份。单个作品最多 100 MB，总量超过 `MAX_TOTAL_BYTES`（默认 9 GiB，低于 R2 免费的 10 GB）后拒绝新上传。作者可以用删除凭据让码失效。
- 管理器：分享总是上传整个作品（没有“只含设置”）。上传钥匙随软件自带，用户不用填写。导入时自动识别 `CP-` 码，下载图片和视频，逐个核对 SHA-256，通过后才保存。上传和下载都显示进度，窗口不会卡住。
- 测试：`tests/minecodex-cloud-share.test.mjs` 和 `tests/minecodex-cloud-manager.tests.ps1` 都在本机模拟的云端上运行（`tests/support/cloud-share-server.mjs`，即真实的 Worker 代码加内存存储桶）。
- 安装包里的 `engine/minecodex/cloud.json` 已写入线上地址 `https://codexpage-share.jipaifanyyds.workers.dev`，管理器的分享窗口会出现云端选项。
- 管理器启动后台进程时让 Node 走代理：沿用 `HTTP(S)_PROXY` 环境变量，没有时读取 Windows 系统代理。每次请求的超时按数据大小放宽，网络出错重试两次。

## 需要你本人完成（账号相关）

1. 注册 Cloudflare 账号（免费）。
2. 在控制台开通 R2。Cloudflare 可能要求绑定支付方式，免费额度内不扣费。
3. 新建存储桶，名字为 `codexpage-share`。再加一条生命周期规则：前缀 `pending/` 的对象 1 天后删除，用来清掉没传完的上传。
4. 在本目录的终端里运行 `npx wrangler login`，在弹出的浏览器里登录并授权。登录由你本人完成，账号密码不交给 Claude 或 Codex。

## 之后由我来做（每一步部署前都会先问你）

1. 生成上传钥匙：`node tools/cloud/new-upload-key.mjs 20`。钥匙发给要分享作品的同学，哈希放进服务端，钥匙本身不进安装包。
2. 设置服务端密钥：`npx wrangler secret put UPLOAD_KEYS`，粘贴上一步输出的哈希（用逗号分隔）。
3. 部署：`npx wrangler deploy`，得到 `https://codexpage-share.<你的子域>.workers.dev`。
4. 把这个地址写进 `engine/minecodex/cloud.json` 的 `urls`，用真实服务跑一遍上传和导入，再随 4.0.0 发布。

## 2026-11-29 存储加固（代码已改，尚未部署）

审查发现：随包的公共钥匙可以覆盖任何已知哈希的片段（包括云端壁纸），容量计数在 finish 时才累加且方向不对。按用户同意改为：

- 用公共钥匙分享时，清单里每个素材要带上各片段的哈希（`parts`），片段存在 `chunks/<片段哈希>`，服务端核对字节哈希等于键名，并且只写一次。别人无法在你的哈希下存进其他内容，也无法覆盖已有片段。
- `blobs/<文件哈希>/<序号>`（云端壁纸目录和已发布的 3.9.x 客户端在用）只有维护者钥匙（新的加密变量 `MAINTAINER_KEYS`）能写。
- 容量在片段真正写入时计数，finish 不再累加；公共钥匙每天最多上传 `DAILY_UPLOAD_BYTES`（默认 2 GiB），超出返回 429。
- 片段下载加 `x-content-type-options: nosniff` 和 `content-disposition: attachment`。
- 旧的分享（没有 `parts`）仍按文件哈希下载，兼容。

部署前要做的（需要你本人登录 Cloudflare）：
1. 用 `node tools/cloud/new-upload-key.mjs 1` 生成一把维护者钥匙，把它的哈希设为加密变量 `MAINTAINER_KEYS`，钥匙本身只保存在本机。
2. 按下文“部署记录”的方式压缩 `src/worker.mjs` 并部署。
3. 以后上传云端壁纸时，`upload-blobs.mjs` 的钥匙文件改用这把维护者钥匙。
4. 现有 `meta/usage.json` 是旧算法算出来的，部署后可以按 R2 实际用量改正一次。

## 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/v1/health` | 检查服务是否在线 |
| POST | `/v1/shares` | 需要钥匙。提交作品和文件清单（`{work, assets:[{id, sha256, size, type, parts}]}`，`parts` 是各 2 MiB 片段的哈希，公共钥匙必填；下载新分享的片段用 `GET /v1/chunks/<片段哈希>`），返回短码、删除凭据、片段大小和还需要上传的片段 |
| PUT | `/v1/shares/<码>/parts/<sha256>/<序号>` | 需要钥匙。上传一个片段，请求头 `x-part-sha256` 为该片段的哈希 |
| POST | `/v1/shares/<码>/finish` | 需要钥匙。所有片段都到齐后发布这个码 |
| GET | `/v1/shares/<码>` | 读取作品和文件清单 |
| GET | `/v1/parts/<sha256>/<序号>` | 下载一个片段 |
| DELETE | `/v1/shares/<码>` | 请求头 `x-delete-token` 为删除凭据，让码失效 |

存储桶内容：`pending/<码>.json`（未完成的上传）、`works/<码>.json`（作品、清单和删除凭据的哈希）、`blobs/<sha256>/<序号>`（文件片段）、`meta/usage.json`（已用字节数）。服务端不保存账号、邮箱或使用记录。

## 部署记录（2026-11-16）

用户注册账号并在付款页绑定支付方式、开通 R2 后，在 Cloudflare 网页控制台完成部署（这台电脑没有 npm，没用 wrangler）：

- R2 存储桶 `codexpage-share`（自动位置，西北美；Standard；公开访问关闭），生命周期规则 `clean-unfinished-uploads`：前缀 `pending/`，1 天后删除。
- Worker `codexpage-share`，地址 `https://codexpage-share.jipaifanyyds.workers.dev`（子域名由 Cloudflare 按账号邮箱生成，可在 Workers 设置里更换）。
- 绑定：R2 bucket `SHARE` → `codexpage-share`；变量 `MAX_TOTAL_BYTES` = 9663676416；加密变量 `UPLOAD_KEYS` = 20 把钥匙的 SHA-256 哈希。
- 代码：`src/worker.mjs` 用 esbuild 0.25.12 压成一行（`--minify --format=esm --target=es2022`）后粘贴进在线编辑器并部署。以后改服务端：修改 `src/worker.mjs`，跑 `tests/minecodex-cloud-share.test.mjs`，再用同样方式压缩、粘贴、部署。
- 用户 2026-11-16 决定软件自带公共钥匙（基本防护即可）：第 1 把钥匙写在 `engine/minecodex/cloud.json` 的 `key` 里，随安装包发布。拆开安装包的人能拿到它，但单个作品 100 MB、总量 9 GiB 的上限不变，不会产生费用。若有人滥用，生成一把新钥匙，把新哈希写进 `UPLOAD_KEYS`、删掉旧哈希，再发更新。其余 19 把钥匙保存在维护者本机 `current/.local-evidence/cloud-keys/upload-keys-20261115.txt`（不进安装包、不进 Git），可留作维护者自用。
- 请求日志（Workers Logs）保持 Cloudflare 默认开启，未改动。

线上实测（这台电脑走代理，上传约 27–50 KB/s）：
- 直接调用：2.5 MB 测试作品上传 97 秒、下载 20 秒，文件逐字节一致；错误钥匙返回 401；删除后返回 404。
- 管理器自己的后台调用加发行配置：识别到云端可用，300 KB 上传 19.6 秒（有进度行），导入 2.5 秒并保存图片，测试码已删除。
- 测试留下的少量数据：未完成的上传会被生命周期规则在 1 天内清掉；测试图片的片段（几 MB）留在 `blobs/`；另有一个 300 KB 的测试作品“管理器云端实测”（`works/CP-RXS9R79J0T2W8J.json`）已按用户同意在控制台删除，查询返回 404。
