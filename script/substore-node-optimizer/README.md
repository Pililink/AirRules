# Sub-Store 节点定时优选（Docker Compose）

容器定时从 Sub-Store 拉取源订阅，在容器内启动多个隔离的临时 `mihomo` 实例并发实测所有节点：

1. **多轮连通性与抖动检测**：每节点测 3 轮 `gstatic.com/generate_204`，剔除失活、丢包（`max_loss: 0`）与高延迟节点；
2. **可选 Google / OpenAI / 防送中地区解锁检测**：
   - `check_google: true`：使用 `notebooklm.google.com` 探针踢掉 `location=unsupported` 节点；
   - `check_openai: true`：使用 `ios.chat.openai.com/public-api/mobile/server_status/v1` 校验返回 `HTTP 200`；
   - `check_youtube_gfe: true`：使用 `youtube.com/premium` 校验 `unavail=False` 且 `INNERTUBE_CONTEXT_GL` 非受限区（防 Google 送中）；
3. **按速度排序并回写 Sub-Store 本地订阅**（`source: local`）：保持原节点名不变，配合 `type: fallback` 天然优先使用「零丢包 + 最快」的节点；
4. **防清空熔断**：通过节点数低于 `min_nodes` 时拒绝覆盖 Sub-Store，保留上一版可用订阅。

---

## 目录结构

```text
script/substore-node-optimizer/
├── Dockerfile                # 多架构（arm64 / amd64）：python:3.12-alpine + metacubex/mihomo
├── docker-compose.yml        # 常驻定时服务定义
├── optimize_substore_nodes.py
├── jobs.example.yaml         # 任务配置模板（复制为 jobs.yaml）
└── .env.example              # 环境变量模板（复制为 .env）
```

---

## Mac mini 部署（Docker Compose）

### 1. 初始化配置

```bash
cd ~/src/pililink/AirRules/script/substore-node-optimizer
cp jobs.example.yaml jobs.yaml
cp .env.example .env
# 编辑 .env，填入真实的 SUBSTORE_BASE_URL（以及刷新周期 RUN_INTERVAL_SECONDS，默认 21600 = 6 小时）
nano .env
```

### 2. 先演练一次（不写入 Sub-Store）

```bash
docker compose build
docker compose run --rm substore-optimizer --config /app/jobs.yaml --interval-seconds 0 --dry-run
```

### 3. 启动常驻定时运行

确认演练输出无误后直接启动（启动后立即跑首轮，之后每 6 小时自动运行）：

```bash
docker compose up -d
docker compose logs -f
```

### 常用维护命令

```bash
# 手动立刻触发一轮（例如改完 jobs.yaml 后，无需重新 build）
docker compose restart

# 单次演练某个订阅
docker compose run --rm substore-optimizer --source airport-a --target airport-a-best --interval-seconds 0 --dry-run

# 停止并移除容器
docker compose down
```

---

## 家里路由器透明代理避坑提示

若 Mac mini 挂在开启了 ShellCrash / Mihomo 透明代理的路由器（如 `192.168.100.1`）下：

- 机场国内中转入口（IEPL）解析到国内 IP，会自动走路由器 `cnip -> DIRECT`，测出的是真实直连延迟；
- 若有**境外直连入口节点**，可能会被路由器透明代理二次转发导致测速失真；建议在路由器 ShellCrash 中将 Mac mini 局域网 IP 加入「不代理设备」。
