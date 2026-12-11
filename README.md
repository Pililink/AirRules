# AirRules

这个仓库用于维护自己的 Clash 及分流规则文件，当前核心配置放在 `clash/config/` 下，包含基础线路分组与规则集。  

## 当前配置结构

- `clash/config/base-clash-ruleset.yaml`（及其变体 `2-subscription-clash-rule-set.yaml` = AB、`2-subscription-ac-clash-rule-set.yaml` = AC、`3-subscription-clash-rule-set.yaml` = ABC，四份内容对齐、需同步修改）
  - 代理集配置（`proxy-providers`）
  - 代理组策略（`proxy-groups`）
  - 规则集定义（`rule-providers`）
  - 路由规则（`rules`）
- `clash/ruleset/` 存放自维护规则集；当前 Clash 模板的通用规则源以 ACL4SSR `Clash/Providers`（`LocalAreaNetwork / UnBan / BanAD / BanProgramAD / ChinaDomain / GoogleCN`）为主，代理域名改用 Loyalsoldier，Apple / Xbox / Nintendo / SteamCN / ChinaIP / Linux.do 改用 MetaCubeX `meta-rules-dat` 二进制 `.mrs`（每日自动更新），微软/谷歌/电报/Steam/Epic/GameDownload 等服务分类改用 blackmatrix7，PS/PSN 域名改用本仓库 [psn.list](clash/ruleset/psn.list)（不再依赖第三方 Sony / PlayStation 规则集）

## 关键策略说明

### 人工智能分组（`🤖 人工智能`）优先策略

`🤖 人工智能` 已设置为优先走 **自建 AI 出口**，其次 **美国节点**：

- `🇺🇸 美国节点`：`type: fallback`
  - 入口探测：`https://www.gstatic.com/generate_204`（`expected-status: 204`）
  - 覆盖范围：通过 `filter` 匹配美国节点
  - 探测参数：`interval: 180`、`timeout: 1200`、`max-failed-times: 1`、`lazy: true`
- `🤖 人工智能` 的候选顺序为（base 模板；AB / AC / ABC 模板为 `🛫 AI出口节点` → `C-故障转移` / `C全线路自选`（AC/ABC）→ 各机场`常用`组 → 各机场`全线路自选` → `🚀 节点选择`）：
  1. `🛫 AI出口节点`
  2. `🇺🇸 美国节点`
  3. 其它地区分组（香港、日本、韩国、新加坡、台湾、欧洲、土耳其、印度、俄罗斯、其他）
  4. `🚀 节点选择`

AI 分组默认使用自建 AI 出口（见下文「填充自建 AI 出口」）；**未填 AI出口 订阅时 `🛫 AI出口节点` 为 COMPATIBLE（等同直连），需在面板中手动改选 `🇺🇸 美国节点` 等线路**。

#### Claude 细分分组（`🧠 Claude`）

四个 Clash 模板（base / AB / AC / ABC）在 `🤖 人工智能` 基础上把 Claude / Anthropic 单独拆出：

- 规则：`clash/ruleset/claude.list`（provider `myclaude`），置于 `RULE-SET,myai` 之前命中；`ai.list` 不再包含 Claude 域名
- 分组：`🧠 Claude` 为 `select`，候选与 `🤖 人工智能` 相同，可独立选择线路（如 Claude 固定走 `🛫 AI出口节点`，其他 AI 服务仍走机场节点）

#### AI 规则覆盖范围（补充完善）

自维护的 AI 命中源（`clash/ruleset/ai.list`，唯一来源）覆盖：**除 Claude（拆到 `clash/ruleset/claude.list` → `🧠 Claude`）外，所有 AI 服务都归 `🤖 人工智能`**。

- **OpenAI / ChatGPT**：`DOMAIN-KEYWORD,openai` 负责 `openai.com` / `*.openai.com` / `openaiapi-site.azureedge.net` 等；另列 `chat.com`、`chatgpt.com`、`oaistatic.com`、`oaistatsig.com`、`oaiusercontent.com`、`oaifree.com`
- **Anthropic / Claude**：`anthropic.com`、`claude.ai`、`claude.com`、`clau.de`、`claudemcpclient.com`、`claudemcpcontent.com`、`claudeusercontent.com` 等（已拆至 `clash/ruleset/claude.list`，走 `🧠 Claude`）
- **xAI / Grok**：`grok.com`、`grok.x.com`、`x.ai`、`grokipedia.com`
- **Google AI 全量**：`aistudio.google.com`、`notebooklm.google.com`、`makersuite.google.com`、`ai.google.dev`、`deepmind.google`、`generativelanguage.googleapis.com`、`aiplatform.googleapis.com`、`aida.googleapis.com`、`aisandbox-pa.googleapis.com`、`notebooklm-pa.googleapis.com`、`antigravity.google` / `antigravity.google.com`、`jules.google`、`labs.google`、`cloudaicompanion.googleapis.com`、`geminiweb-pa.clients{,.6}.google.com`、`alkalicore-pa` / `alkalimakersuite-pa.clients6.google.com`、`alkalimakersuiteapplets.pa.googleapis.com`、`webchannel-alkalimakersuite-pa.clients6.google.com`、`geller-pa` / `robinfrontend-pa` / `proactivebackend-pa` / `labstailwind.pa.googleapis.com`、`jetski-webchannel` / `aicode` / `cloudcode-experiments.googleapis.com`、`antigravity-{cli,ide,hub}-auto-updater-974169037036.us-central1.run.app` 等
- **微软系 AI（Copilot / Azure AI）**：`copilot.microsoft.com`、`copilot.cloud.microsoft`、`ai.azure.com`、`grazie.aws.intellij.net`。原先由 ACL4SSR `AI.yaml` 覆盖，该规则集 47 条中 42 条被本仓库更靠前的规则遮蔽（净生效仅 4 条，上游自 2025-12 未更新），已删除 provider 并把这 4 条并入 `ai.list`
- **AI 编程与 Agent**：OpenCode (`opencode.ai`)、Command Code (`commandcode.ai`)、Cursor (`cursor.com` / `cursor.sh` / `cursorapi.com`)、Windsurf & Codeium (`codeium.com` / `windsurf.ai` / `windsurf.com`)、Devin & Cognition (`devin.ai` / `cognition.ai`)、Bolt.new、Lovable (`lovable.dev`)、v0 (`v0.dev`)、Aider (`aider.chat`)、Continue (`continue.dev`)、Augment Code (`augmentcode.com`)、CodeRabbit (`coderabbit.ai`)、JetBrains AI (`jetbrains.ai` / `grazie.ai`)、Tabnine、MarsCode、Trae、Qoder、Kiro、Zed、Sourcegraph
- **模型推理 API 与云平台**：Groq (`groq.com`)、Cerebras (`cerebras.ai`)、Together AI (`together.ai`)、Fireworks AI (`fireworks.ai`)、DeepInfra (`deepinfra.com`)、OpenRouter (`openrouter.ai`)、Mistral AI (`mistral.ai`)、Cohere (`cohere.com` / `cohere.ai`)
- **主流国外 AI 对话 / 搜索 / 社区**：Perplexity (`perplexity.ai`)、Poe (`poe.com`)、Character.AI (`character.ai`)、Phind (`phind.com`)、DuckDuckGo AI (`duck.ai`)、Meta AI (`meta.ai`)、Dify (`dify.ai`)、Kimi / Moonshot (`kimi.ai` / `moonshot.ai`)
- **中国厂商海外版**：WorkBuddy / CodeBuddy 国际版 (`workbuddy.ai` / `codebuddy.ai`)、Qwen 国际站 (`qwenlm.ai`)、MiniMax 国际版 (`minimax.io` / `hailuoai.video`)、豆包海外版 Dola / 旧 Cici (`dola.com` / `ciciai.com`)、扣子国际版 (`coze.com`)、可灵国际站 (`kling.ai` / `klingai.com`)、即梦海外版 (`dreamina.capcut.com`)、Manus、Skywork、阶跃国际版 (`stepfun.ai`)、01.AI、PixVerse、Vidu、Genspark。国内服务不进 AI 组：`z.ai`、`qwen.ai`、`dashscope-intl.aliyuncs.com` 和 CodeBuddy 的 `myqcloud.com` COS 桶交给后面的 ChinaDomain 直连；`workbuddy.cn`、`codebuddy.cn`、`minimaxi.com`、`stepfun.com`、`bigmodel.cn` 以及 `tencent.com` / `myqcloud.com` 整域也不写入
- **图像 / 视频 / 音乐 / 语音多模态 AI**：Midjourney (`midjourney.com`)、Sora (`sora.com`)、Runway (`runway.com` / `runwayml.com`)、Luma AI (`lumalabs.ai`)、Pika (`pika.art`)、Krea AI (`krea.ai`)、Ideogram (`ideogram.ai`)、Recraft (`recraft.ai`)、Black Forest Labs (`blackforestlabs.ai`)、Stability AI (`stability.ai`)、ElevenLabs (`elevenlabs.io`)、Suno (`suno.com` / `suno.ai`)、Udio (`udio.com`)、Jasper AI (`jasper.ai`)、NovelAI (`novelai.net`)、Leonardo、HeyGen、D-ID、Synthesia、Clipdrop、Tripo3D

**模型下载站明确禁止进入 `🤖 人工智能`**，始终走 `🪜 代理域名`：HuggingFace（`hf.co` / `hf.space` / `huggingface.co`）、Ollama（`ollama.com`）、Replicate（`replicate.com` / `replicate.delivery`）流量大，避免打满 AI 组的美区自动优选。这条不是靠“`ai.list` 里没写”维持的：`rules` 中 `RULE-SET,myproxy` 排在 `RULE-SET,myai` **之前**，即使误投入 `ai.list` 也不会生效。

**通用 SaaS 依赖同样不进 `🤖 人工智能`**（与 `challenges.cloudflare.com` 同一原则）：`auth0.com`、`stripe.com`、`identrust.com`、`arkoselabs.com`、`livekit.cloud`、`events.statsigapi.net`、`api.statsig.com` 已从 `ai.list` 移到 `proxy.list`（走 `🪜 代理域名`）；`sentry.io`、`intercom.io`、`intercomcdn.com` 从 `ai.list` 删除，Claude 侧需要的同样域名由 `claude.list` 精确覆盖（出口一致性要求）。理由：这些是全网共用的第三方依赖，放进 AI 组会让任意站的 Auth0 登录、Stripe 结账、Sentry 上报跟着换出口 IP，正是 README 里排除 Turnstile 想避开的问题。

**Google Antigravity / Cloud Code 地区风控**：`cloudcode-pa.sandbox.googleapis.com`、`daily-` / `autopush-` / `preprod-daily-cloudcode-pa.sandbox.googleapis.com`、`cloudcode-pa.googleapis.com` 必须先于 UnBan、GoogleCN 等直连规则命中 AI 组，避免 API 以本地出口访问触发服务端地区限制（与 OAuth `gstatic.com`/`recaptcha.net` 同理）。沙箱段已从 `DOMAIN-SUFFIX,sandbox.googleapis.com` **收窄到 cloudcode 家族**：那是 Google 通用沙箱域，整族匹配会把非 AI 的沙箱 API 一并拉进 AI 出口；Clash 侧用 `DOMAIN-WILDCARD,*-cloudcode-pa.sandbox.googleapis.com` 覆盖 `autopush-` / `preprod-daily-` 等变体。

- Clash：`clash/ruleset/ai.list`（`myai`）为主，四份模板另内联同一组规则，置于 `RULE-SET,unban` / `RULE-SET,cn` 等直连规则之前，位于 `RULE-SET,myai` 之后作为 provider 拉取失败时的兜底

### 其他分组

- 基础区域组使用 `fallback`（`expected-status: 204`、`interval: 180`、`timeout: 1200`、`max-failed-times: 1`、`lazy: true`），稳定锁定首个可用节点并在失活或高延迟超时时快速切换；AC / ABC 模板另为 C 机场提供 `C-故障转移` 自动故障转移组。
- 关键用途规则：
  - `🚀 节点选择` 作为总入口
  - `🐟 漏网之鱼` 兜底全部流量
  - `📲 电报消息 / 🎮 游戏服务 / 🕹️ PSN 服务 / 🍎 苹果服务 / 🪟 微软服务 / 🇬 谷歌服务 / 🐧 Linux.do` 按用途分流（`🕹️ PSN 服务` 默认 `REJECT`，见下文「PSN 服务分组」）
  - 规则源使用 ACL4SSR 的 `LocalAreaNetwork / UnBan / BanAD / BanProgramAD / ChinaDomain / GoogleCN`，以及 MetaCubeX `meta-rules-dat` `.mrs`（`apple / xbox / nintendo / steam@cn / linuxdo / geoip cn`）
  - 代理域名改用 [Loyalsoldier/clash-rules](https://github.com/Loyalsoldier/clash-rules) `proxy.txt`（`behavior: domain`，每日更新）替代 ACL4SSR `ProxyGFWlist`
  - `Microsoft / Google(No_Resolve) / Telegram(No_Resolve) / Steam(No_Resolve) / Epic / GameDownload` 改用 blackmatrix7：ACL4SSR 这几类已 1–3 年未更新；`.cn` 域名由前置的 ChinaDomain（含 `DOMAIN-SUFFIX,cn`）直连，不受影响；blackmatrix7 Microsoft 含 xbox 域名，`game-xbox` 已前移到 `microsoft` 之前；`game-epic` 已前移到 `cn` 之前避免被 ChinaDomain 遮蔽
  - `🎮 游戏服务` 补充 blackmatrix7 平台规则（No_Resolve）：Blizzard、EA、Riot、UBI、Rockstar、HoYoverse、Garena、Gog、2KGames、Supercell；其中国服域名（`.cn`、`163.com`、`netease.com`）由前置 ChinaDomain 直连。PS/PSN 已从该组拆出，见下文「PSN 服务分组」
  - `clash/ruleset/speedtest.list` 补充 blackmatrix7 Speedtest 未覆盖的测速域名（来源 SukkaW），与上游同归 `📈 网络测试`
  - `clash/ruleset/reject.list`、`clash/ruleset/ignore.list` 和 `clash/ruleset/proxy.list` 作为自定义拦截/直连/代理覆盖规则，优先级高于 ACL4SSR 通用规则（`reject.list` 走 `🛑 广告拦截`，默认 `REJECT`）

### PSN 服务分组（`🕹️ PSN 服务`）

PS/PSN 相关规则原先由 `game-sony`（ACL4SSR `Ruleset/Sony.yaml`）与 `game-playstation`（blackmatrix7 `PlayStation_No_Resolve`）指向 `🎮 游戏服务`，但这两条规则排在 `- RULE-SET,cn,🇨🇳 直连域名` 之后——而 ACL4SSR `ChinaDomain` 恰好也含 `playstation.com` / `playstation.net` / `playstationnetwork.com` / `sony.com` / `sonyentertainmentnetwork.com`，命中即定向 `🇨🇳 直连域名`（`[DIRECT]`），所以这两条规则**从未生效过**（死规则）。

现在改为：

- 新增 `🕹️ PSN 服务`（`type: select`，`proxies: [REJECT, DIRECT, 🎮 游戏服务]`，**首项即默认选中 REJECT**），分组放在 `🎮 游戏服务` 之前：REJECT = 断网（默认）、DIRECT = 恢复直连、`🎮 游戏服务` = 跟随游戏线路（需要给 PSN 走代理/加速时选它）。注：图标用 🕹️（摇杆）而非 🎮，与 `🎮 游戏服务` 在面板里一眼区分
- PS 域名统一为一条自维护规则集（`mypsn`），**前置到 `RULE-SET,cn` 之前**：

  | 规则 | 来源 | 内容 |
  | --- | --- | --- |
  | `RULE-SET,mypsn` | 自维护 `clash/ruleset/psn.list` | 12 条（10 条 suffix + 2 条通配）：PSN 核心（`playstation.com` / `playstation.net` / `playstationnetwork.com` / `sonyentertainmentnetwork.com`）、Sony 官方域（`sony.com` / `sony.com.cn`）、PS 事业部（`sonyinteractive.com` / `sie.com` / `scea.com`）、`.playstation` 顶级域，以及 `DOMAIN-WILDCARD,playstation.*` + `*.playstation.*` |

- PS 域名极简：对比 [meta-rules-dat `geosite/playstation`](https://github.com/MetaCubeX/meta-rules-dat)、[v2fly `data/playstation`](https://github.com/v2fly/domain-list-community)、blackmatrix7 `PlayStation_No_Resolve`，PSN 核心在各家都只是 `playstation.com` / `playstation.net` / `playstationnetwork.com` / `sonyentertainmentnetwork.com` 这 4 条（meta-rules-dat 与 v2fly 另加裸 `playstation`，blackmatrix7 只有这 4 条），因此不需要引宽泛的第三方列表
- 各国/地区域名靠通配覆盖：在候选中实测以下 20 个 `playstation.<ccTLD>` 有 A 记录（`.co.uk`、`.de`、`.fr`、`.ca`、`.nl`、`.ch`、`.se`、`.no`、`.fi`、`.dk`、`.cz`、`.ru`、`.ie`、`.co.nz`、`.com.tr`、`.co.kr`、`.co.in`、`.com.ph`、`.com.ar`、`.com.cn`；未穷举所有 ccTLD），`DOMAIN-SUFFIX,playstation.com` 盖不住它们，因此用 `DOMAIN-WILDCARD,playstation.*`（地区顶级域本身）+ `*.playstation.*`（其子域）。mihomo 的 `*` 匹配零或多个字符且包含点（见 `component/wildcard/wildcard.go`），故 `playstation.*` 能命中 `playstation.co.uk`。代价：含 `playstation` 作为中间标签的第三方域名也会被拦（如 `x.playstation.example.com`），实际不存在此类站点
- `sie.com` 实测 301 到 `sonyinteractive.com`（标题 *Sony Interactive Entertainment*），不拦等于给已拦的 `sonyinteractive.com` 留后门
- 原来的 `game-sony`（ACL4SSR `Ruleset/Sony.yaml`）与 `game-playstation`（blackmatrix7 `PlayStation_No_Resolve`）两个 provider 及其规则已删除：两家并集去重后只有 5 条（4 条 PSN + `sony.com`），blackmatrix7 那个文件头写着 `TOTAL: 4`、最近一次提交为 2025-06 时内容仍是这 4 条，上游自动更新价值低于“单一可见来源”。上游地址已作为注释写入 `psn.list` 头部，新增域名时人工比对后补一行
- `sony.com` 与 `sony.com.cn` 也归入 `🕹️ PSN 服务`（有意为之）：会连带阻断 Sony 官网 / 音乐 / 影业 / 相机页面 / Sony 中国；不需要时删掉 `psn.list` 里对应行
- 面板把 `🕹️ PSN 服务` 改选 `DIRECT` 即可临时恢复 PSN，改选 `🎮 游戏服务` 则 PSN 跟随游戏线路出网；不用改配置。注意 `🎮 游戏服务` 默认首项是 `🎯 全球直连`，选它等于直连，要先在该组里选好节点才有意义

落地时的硬约束（人工核对）：`mypsn` provider 必须存在、`RULE-SET,mypsn` 必须早于 `RULE-SET,cn`、不得再引用 `game-sony` / `game-playstation`、`🕹️ PSN 服务` 分组必须存在且 `proxies` 严格等于 `[REJECT, DIRECT, 🎮 游戏服务]`（并校验 `🎮 游戏服务` 真实存在，避免悬空引用导致 Mihomo 拒载）、`psn.list` 必须含全部域名与两条通配且不得混入其他规则类型。

> 范围：`🕹️ PSN 服务` / `psn.list` 只在 Clash 模板里生效。`free-clash-rule-set.yaml` 是精简的免费节点链路池模板，不含游戏/平台分组，也未接入 PSN 规则。

`🕹️ PSN 服务` 只覆盖域名维度：PSN 登录 / 商店 / 下载更新 / 联机认证会按该组当前选择（默认 REJECT）处理，但 PS5 上的 YouTube、Netflix、浏览器等第三方应用不受影响。要连第三方应用一起断、或者要按设备（而不是按域名）来封，推荐在路由器上按该设备的 **MAC 地址**封禁：比 Clash 的 `SRC-IP-CIDR` 更精准，不受 DHCP 换 IP 影响，也不用关设备 IPv6。

## 使用方式（简要）

- 每次修改任一 Clash 模板（`base-clash-ruleset.yaml`，或 AB / AC / ABC 的 `2-` / `3-subscription-*.yaml`）后，确保 Clash 重新加载配置；公共规则（如 PSN、AI）需四个模板同步修改（仓库不带 CI，全靠人工核对）。
- 自维护规则集（`reject.list` / `psn.list` / `ai.list` / `claude.list` / `ignore.list` / `proxy.list`）是通过 `raw.githubusercontent.com/<repo>/main/...` 拉取的，**改动必须先 push 到 `main` 才会被订阅拉到**；各 provider 的 `interval` 为 7200 秒（2 小时），本地测试可先将 `path` 指向本地文件。
- 更新订阅或远程规则前可先检查 `rule-providers` 链接是否可达。
- 对于远程规则文件变化，确认 `path` 目录（如 `./rule_provider/`、`./proxy_provider/`）存在对应文件或能被规则源自动更新。

## 兼容建议

- `fallback` 组与 `url-test` 可共存：上层 select 组（如 `🤖 人工智能`）决定优先级，底层各组决定各自选择逻辑。
- 建议在高并发环境中降低无效测试比例：保持较小 `interval` 的 `fallback/url-test` 对可用性更敏感的组，避免过度拉低测试效率。

## 本地记录

本仓库最近的调整重点：

- 将 `🇺🇸 美国节点` 放到 `🤖 人工智能` 的第一候选
- 保留原有各国家地区 `url-test` 组，继续作为稳定备选线路
- 修复规则模式下 Google 账号登录点击无反应（[XTLS/Xray-core#1618](https://github.com/XTLS/Xray-core/discussions/1618)）：ACL4SSR `UnBan`（直连）含 `ssl.gstatic.com`/`www.gstatic.com` 等，且 `google-cn`（直连）含 `recaptcha.net`，均排在 Clash 模板的 google 规则集之前，导致 OAuth 登录页静态资源/验证组件走直连而 `accounts.google.com` 走代理，出口 IP 不一致被 Google 风控拦截（全局模式正常）。已在各端把 `gstatic.com`、`recaptcha.net` 强制走代理（Clash 内联到 🇬 谷歌服务并置于 UnBan 之前），保证与 accounts.google.com 同出口。url-test 探测不受影响（健康检查直接走被测节点、不经过路由规则）
- 新增 PT / tracker 直连规则：采用 [blackmatrix7/ios_rule_script PrivateTracker](https://github.com/blackmatrix7/ios_rule_script/tree/master/rule/Clash/PrivateTracker)（当前 248 条），覆盖常见 PT 站点和 tracker / announce 域名；Clash 直接引用上游规则，均在通用分流规则之前匹配为直连，避免 Fake-IP、代理及代理 DNS 影响私有站汇报和 IPv6 announce
- 统一补全国外 AI 命中源（`clash/ruleset/ai.list`）：新增 Claude/Anthropic、Google AI 全量（AI Studio/NotebookLM/MakerSuite/DeepMind/`generativelanguage`/`aiplatform`/`aida`/`aisandbox-pa`/`notebooklm-pa`）以及 openrouter/perplexity/meta.ai/mistral/cohere/cursor/jetbrains/kimi/moonshot/grokipedia 等国外平台
- Google Antigravity / Cloud Code 地区风控：`daily-cloudcode-pa.sandbox.googleapis.com`、`sandbox.googleapis.com`、`cloudcode-pa.googleapis.com`、`aiplatform.googleapis.com` 等必须在 UnBan / GoogleCN 等直连规则之前命中 AI 组，避免 API 以本地出口触发服务端地区限制；Clash 内联前置
- **模型下载站固定走 `🪜 代理域名` 不进 `🤖 人工智能` 分组**：HuggingFace（`hf.co`/`hf.space`/`huggingface.co`）、Ollama（`ollama.com`）、Replicate（`replicate.com`/`replicate.delivery`）流量大，已在 AI 命中源显式排除（Clash 经 `proxy.list`），避免打满美区自动优选

- 修复 PS/PSN 规则长期失效并统一收敛到单一来源：`game-sony` / `game-playstation` 原先排在 `RULE-SET,cn` 之后，而 ACL4SSR `ChinaDomain` 含同套 `playstation.*` / `sonyentertainmentnetwork.com` / `sony.com` 域名，命中即直连 → 两条规则从未生效。现新增 `🕹️ PSN 服务` 分组与自维护 `clash/ruleset/psn.list`（12 条：10 条 `DOMAIN-SUFFIX` + 2 条 `DOMAIN-WILDCARD`，在两家上游基础上补了 `playstation.com.cn` / `sony.com.cn` / `sonyinteractive.com` / `sie.com` / `scea.com` 与地区域名通配），删除两个第三方 Sony / PlayStation provider；规则前置到 `cn` 之前
- 补充中国厂商海外版 AI 命中：WorkBuddy / CodeBuddy 国际版及 Qwen、Z.ai、MiniMax、Dola、Coze、可灵、Dreamina、Manus 等海外产品域名；国内 `.cn` 站与腾讯云整域不写入
- 补充 Google AI / Antigravity 端点 21 条（`ai.list`）：`jetski-webchannel`（内部全双工 relay，流式输出靠它）、`aicode` / `cloudcode-experiments`、`geminiweb-pa.clients{,.6}`、`alkalicore-pa` / `alkalimakersuite-pa.clients6` / `alkalimakersuiteapplets.pa` / `webchannel-alkalimakersuite-pa.clients6`、`geller-pa`（记忆/上下文）/ `robinfrontend-pa`（语音）/ `proactivebackend-pa` / `labstailwind.pa`、`antigravity.google.com`（`antigravity.google` 后缀盖不住，两者解析到不同 IP）、`antigravity-{cli,ide,hub}-auto-updater-974169037036.us-central1.run.app`。全部做过 DNS 验证，均解析到 Google / Cloud Run 真实 IP。有意**不写入** `firebaseremoteconfig` / `firebaseinstallations` / `oauth2.googleapis.com`：它们是全网共用的 Google 基础服务，放进来会把其他 App 的 Firebase / OAuth 流量一并拉进 AI 出口
- **沙箱段收窄**：`DOMAIN-SUFFIX,sandbox.googleapis.com` → cloudcode 家族（`DOMAIN,cloudcode-pa.sandbox.googleapis.com` + `DOMAIN,daily-…` + `DOMAIN-WILDCARD,*-cloudcode-pa.sandbox.googleapis.com`）。共 5 处同步：`ai.list` + 四份 Clash 模板。目的：`.sandbox.googleapis.com` 是 Google 通用沙箱域，整族匹配会把非 AI 的沙箱 API 一并送进 AI 出口
- **删除 ACL4SSR `Ruleset/AI.yaml` provider**：该文件 47 条中 42 条被本仓库更靠前的规则（`myignore` / `myclaude` / `myai` / `myproxy`）遮蔽，净生效仅 4 条，且上游自 2025-12-06 未更新。4 条（`copilot.microsoft.com`、`copilot.cloud.microsoft`、`ai.azure.com`、`grazie.aws.intellij.net`）已并入 `ai.list` 的「微软系 AI」段，行为不变但少一条 7200s 轮询的外部依赖（与 PSN 收敛到 `psn.list` 同一思路）
- **通用 SaaS 依赖域移出 AI 组**：`auth0.com` / `stripe.com` / `identrust.com` / `arkoselabs.com` / `livekit.cloud` / `events.statsigapi.net` / `api.statsig.com` 移到 `proxy.list`；`sentry.io` / `intercom.io` / `intercomcdn.com` 直接从 `ai.list` 删除（Claude 侧由 `claude.list` 精确覆盖）。此前它们会让任意站的 Auth0 登录、Stripe 结账、Sentry 上报跟着换出口 IP——与 README 里排除 `challenges.cloudflare.com` 的理由相矛盾。附带 `featuregates.org`（OpenAI 早期特性开关，已弃用）直接删除
- **删除 `clash/pililink.ini`**：subconverter 模板，与主模板已严重漂移（缺 21 个规则源含 `myclaude` / `mypsn`，仍引用 Sony 平台 / ProxyGFWlist / GoogleFCM / ChinaMedia 等已弃用源，`ai.list` 指向组名 `💬 OpenAi`），确认不再使用后整文件移除
- **下载站排除改为结构性保证**：`rules` 里把 `RULE-SET,myproxy` 提到 `RULE-SET,myai` 之前（现顺序 `myignore → myclaude → myproxy → myai`）。此前「HF / Ollama / Replicate 不进 AI 组」只靠“`ai.list` 里没写”，误加就会命中 `myai`；现在 `proxy.list` 先命中，即使误写进 `ai.list` 也会被 `🪜 代理域名` 截住。两表当前交集为空，交换顺序不改变任何现有域名的走向；写在 `ai.list` 头部注释与 README 中
- **`ai.list` 健康检查**（199 → 184 条，−15）：DNS（AliDNS DoH，避开本地污染）+ NS 委派 + 典型子域探测三重核对，删除 4 条死条目：`commandcode.dev`、`windsurf.build`（无委派、整域不存在）、`characterai.com`（NS 指向 afternic，域名在售，真站 `character.ai` 已单独列出）、`grazie.aws.intellij.net`（上一轮从 ACL4SSR `AI.yaml` 并进来的 4 条之一，实测 NXDOMAIN）；另删 11 条被同文件 `DOMAIN-KEYWORD` 完全覆盖的品牌后缀（`openai.com` / `opencode.ai` / `commandcode.*` / `codeium.*` / `perplexity.*` / `midjourney.com` / `elevenlabs.*`），删前已用模拟匹配确认 `openai.com` / `api.openai.com` / `auth.openai.com` 等仍被 keyword 命中。保留 8 条 apex 无 A 记录但 NS 委派正常的 CDN/API 后缀（`oaiusercontent.com` → `files.` 有记录、`codebuddy.ai` → `www.`/`api.` 有记录、`poecdn.net`、`play.ht`、`manuscdn.com`、`skyworkcdn.com`、`codeiumdata.com`、`cursorapi.com`）。核查同时确认：`ai.list` 无重复条目、0 条被 `myignore` 抢占、与 `claude.list` 无重叠
- **删除 Loon / Surfboard 两端**：`loon/`（AC 模板 + `sub-store-fill-loon-proxies.js` + 2 个 list）与 `Surfboard/`（模板 + 2 个 list）整体移除，`script/test-sub-store-file-scripts.js` 里对应的 Loon 用例一并删除。仓库现在只维护 Clash / mihomo 一种配置形态
- **移除 sing-box 链路**：`sing-box/`（config 模板、`rules_json/` 源、`rules_srs/` 编译产物、`sub-store-merge-airrules.js`）整体删除。原因：官方 sing-box 没有 `proxy-providers` + `filter` 等价物，模板里地区组只能是占位符，实际使用成本最高；且它是 `ai.list` 必须手工双向镜像到 `rules_json/ai.json` 的唯一原因。删后 AI 域名只维护 `clash/ruleset/ai.list` 一处。配套：`.github/workflows/`（原 `compile-rules.yml`，兼做 sing-box 编译、Clash 校验与编译产物自动回写）整体移除，仓库不再使用 GitHub Actions，一致性靠人工核对
- **新增自维护拦截规则集（`clash/ruleset/reject.list` → `myreject` → `🛑 广告拦截`）**：五份 Clash 模板（base / AB / AC / ABC / free）同步接入 `myreject` provider 并置于自定义覆盖规则最前（`myreject → myignore → ...`），首批收录 T3 Code 遥测与追踪端点（`ingest.t3.codes`、`us-east-1.aws.edge.axiom.co`、`clerk-telemetry.com`），均精确到单主机，不影响 `axiom.co` 控制台与 `clerk.t3.codes` 正常登录
- **修复高优规则触发提前 DNS 解析，并过滤 B 机场低质自动优选节点**：
  - `clash/ruleset/ignore.list` 第 18–20 行 3 条 `IP-CIDR`（`100.64.0.0/10`、`115.190.88.0/21`、`115.190.80.0/21`）补全 `,no-resolve`，避免在顶层 `RULE-SET,myignore` 处对所有未命中前 5 条的域名触发提前本地解析
  - 四份对齐 Clash 模板（base / AB / AC / ABC）的 `game-steam` provider 统一切换为 blackmatrix7 `Steam_No_Resolve.yaml`（`path: ./rule_provider/blackmatrix7-steam-no-resolve.yaml`），消除 12 条无 `no-resolve` 的 `IP-CIDR`，与其余 blackmatrix7 游戏规则集保持一致
  - AB / ABC 模板的 B 机场 8 个地区 `url-test` 分组（`B-香港节点` ～ `B-其他地区`）追加 `exclude-filter` 排除 `免费|下载专用` 节点，避免自动优选落在免费或下载专用节点上（`B全线路自选` 仍保留全量供手动选用）
- **优化代理稳定性（6h 订阅防抖、地区组改 `fallback`、新增 `C-故障转移` 与定时监控）**：
  - 四份对齐 Clash 模板（base / AB / AC / ABC）的机场 `proxy-providers` 刷新周期由 `interval: 300`（5 分钟）调整为 `21600`（6 小时），避免动态子域机场每 5 分钟因 `server` 域名变更触发 Mihomo 销毁重建全部节点并清空测速历史；所有 `proxy-providers.health-check` 补全 `timeout: 5000` 与 `lazy: true`
  - 四份对齐模板的所有地区组由 `url-test` 切换为 `fallback`（`expected-status: 204`、`interval: 180`、`timeout: 1200`、`max-failed-times: 1`、`lazy: true`），`🛫 AI出口节点` 同步补全 `expected-status: 204`：既消除 `url-test` 延迟横跳，也避免 `max-failed-times: 3` 导致死节点滞留
  - AC / ABC 模板新增 `C-故障转移`（`type: fallback`，`use: [C机场]`，同参数），放在 `C全线路自选` 之前供主控/AI/各服务组选用
  - `clash/ruleset/ignore.list` 补全 `time.windows.com` 与 `time.apple.com` 直连，避免系统 NTP UDP 123 落入代理超时
  - 新增 Windows 网络连通性定时监控脚本 `script/Monitor-ClashNetwork.ps1`，支持国内外 10 站点并发探测与 Mihomo 当前策略组/出口节点记录
- **新增 `🐧 Linux.do` 独立策略组与 `linuxdo` 规则集**：四份对齐模板（base / AB / AC / ABC）新增 MetaCubeX `geosite/linuxdo.mrs`（`behavior: domain`、`format: mrs`、`interval: 86400`，覆盖 `linux.do` 与 `ldstatic.com`）并置于 `RULE-SET,proxy` 之前指向 `🐧 Linux.do`（可独立选节点或直连）；同步从 `clash/ruleset/proxy.list` 移除重复的 `DOMAIN-SUFFIX,linux.do`（避免被前置的 `myproxy` 抢占，`free-clash-rule-set.yaml` 仍由 Loyalsoldier `proxy.txt` 兜底代理）
- **全面规则集巡检与升级（修复冲突、清理冗余源、切换 MetaCubeX `.mrs`）**：
  - 修复跨表遮蔽：从 `clash/ruleset/claude.list` 移除通用 `DOMAIN-SUFFIX,statsigapi.net`（Claude 自身走 `statsig.anthropic.com` 已由 `DOMAIN-KEYWORD,anthropic` 覆盖），避免继续遮蔽 `proxy.list` 的 `events.statsigapi.net` 并拉偏其他站点流量
  - 修复 `ChinaDomain` 遮蔽 Epic：四份主模板将 `RULE-SET,game-epic,🎮 游戏服务` 前移到 `RULE-SET,cn` 之前，使 `🎮 游戏服务` 切代理时 Epic 域名真正生效
  - 删除 4 个冗余/失效 provider：`game-origin`（7/7 已被 `game-ea` 覆盖）、`game-battle`（8/8 已被 `game-blizzard` 覆盖）、`game-ubisoft`（1/1 已被 `game-ubi` 覆盖）、`download`（ACL4SSR `Download.yaml` 仅含 `smtp` 与宽泛的 `aria2`，五份模板同步移除）
  - 升级老旧 ACL4SSR 源：`apple` / `game-xbox` / `game-nintendo` / `steam-cn` / `cnip`（含 `free-clash-rule-set.yaml` 的 `steam-cn` 与 `cnip`）切换为 MetaCubeX `meta-rules-dat` 每日更新二进制 `.mrs`（`apple.mrs` 消除 ACL4SSR 宽泛的 `akadns.net` / `crashlytics.com` 误伤，`geoip/cn.mrs` 补齐国内 IPv6 段）；`game-download` 切换为 `blackmatrix7/GameDownload.yaml`
- **稳定性系统加固（消除 `fallback` 误杀抖动、过滤 A 机场失效直连节点、IEPL 默认主力）**：
  - 四份主模板（base / AB / AC / ABC）顶层补齐 `unified-delay: true`、`keep-alive-idle: 600`、`keep-alive-interval: 30`，对齐机场原生配置并减少长连接静默断流
  - 全部地区 `fallback` 保持 HTTPS 探活（避免 `unified-delay` 二次 `HEAD` 被机场劫持明文 HTTP），并放宽至 `interval: 300`、`timeout: 3000`、`max-failed-times: 2`（`C-故障转移` `timeout: 3500`），避免无中转/美欧节点因握手超 `1200ms` 被频繁误杀与每 3 分钟来回切换
  - AB / AC / ABC 模板的 A 机场 8 个地区 `fallback` 分组（`A-香港节点` ～ `A-其他地区`）追加 `exclude-filter` 排除 `直连|CTCM` 节点（`A全线路自选` 仍保留全量供手动选用）
  - AB / ABC 模板将 `🚀 节点选择` 与 `🔗 AI前置节点` 默认首位调整为 `B机场常用`，`B机场常用` 首位调整为 `B-香港节点`（高冗余低延迟 IEPL 专线优先）

## 节点体检脚本

`script/Check-ClashNodeGoogleRegion.ps1`：批量检测节点是否被 Google 判为「不支持地区」（会触发 Antigravity / Gemini Code Assist 的 `400 FAILED_PRECONDITION: User location is not supported`）。

- 读节点：默认扫 Clash Verge 的 `proxy_provider\*.yaml`；也可 `-ConfigPath <clash yaml>`（支持 `proxies:` 与 `proxy-providers` 的 path/url）
- 并发：起 N 个临时 mihomo 内核（独立端口 + 独立 data 目录），**不影响正在运行的 Clash**，135 个节点约 100 秒
- 判定：`GET https://notebooklm.google.com/` 不跟随跳转，`Location` 含 `location=unsupported` → 被拦；同时记录出口 IP / 国家 / ASN
- 不读任何账号凭据，不写入外部服务

```powershell
.\script\Check-ClashNodeGoogleRegion.ps1 -Filter '美国|台湾' -Parallel 10 -Csv .\result.csv
```

> 实测教训：同一机场同一 /24 的 `美国01`（可用）与 `美国02`（被拦）在 ipinfo 里都显示 US —— 所以只能逐 IP 实测，不能按「美国节点」整体判断；延迟也与可用性无关。

### 网络连通性定时监控脚本

`script/Monitor-ClashNetwork.ps1`：并发探测常用国内外 10 个站点（百度/淘宝/B站/微信/知乎 + Google/GitHub/Cloudflare/YouTube/OpenAI），并自动读取本机 Mihomo API 记录当前 `🚀 节点选择`、`🤖 人工智能`、`🧠 Claude`、`🔗 AI前置节点` 的实际落点节点与耗时，追加写入 CSV 以便排查抖动与断连。

```powershell
# 单次探测并写入默认日志（%LOCALAPPDATA%\clash-network-monitor\network-log.csv）
.\script\Monitor-ClashNetwork.ps1
```

## Sub-Store 使用说明（base/AB/AC/ABC）

`base-clash-ruleset.yaml`、`2-subscription-clash-rule-set.yaml`（AB）、`2-subscription-ac-clash-rule-set.yaml`（AC）和 `3-subscription-clash-rule-set.yaml`（ABC）可以直接作为 Sub-Store 远程文件托管使用，建议按文件分别建立订阅。若你只做规则定制，这些文件本身更推荐只维护 `proxy-groups` 与 `rules`，把机场订阅链接留空，避免暴露个人链接。

### 1. 新增远程文件

在 Sub-Store 中按以下方式新增文件：

- 文件选择 > 创建文件
- 类型：`文件`
- 来源：`远程`
- 地址：粘贴以下对应 URL
  - base：
    `https://raw.githubusercontent.com/Pililink/AirRules/refs/heads/main/clash/config/base-clash-ruleset.yaml`
  - 2-subscription（AB）：
    `https://raw.githubusercontent.com/Pililink/AirRules/refs/heads/main/clash/config/2-subscription-clash-rule-set.yaml`
  - 2-subscription（AC）：
    `https://raw.githubusercontent.com/Pililink/AirRules/refs/heads/main/clash/config/2-subscription-ac-clash-rule-set.yaml`
  - 3-subscription（ABC）：
    `https://raw.githubusercontent.com/Pililink/AirRules/refs/heads/main/clash/config/3-subscription-clash-rule-set.yaml`

### 2. 编辑文件脚本（动态填充订阅地址）

在 Sub-Store 中创建所需的机场订阅或组合订阅后，复制它们面向 Clash/Mihomo 的**完整下载地址**。脚本不再接收订阅名称，也不再使用 `base` 拼接地址，而是把完整 HTTP(S) URL 原样写入 `proxy-providers`。

完整地址示例：

- 普通订阅：`https://sub.example.com/token/download/Qcloud?target=ClashMeta`
- 组合订阅：`https://sub.example.com/token/download/collection/MyGroup?target=ClashMeta`

脚本参数对应关系：

- `a` -> `A机场`
- `b` -> `B机场`
- `c` -> `C机场`
- `sub` -> `机场1`

完整地址通常包含私密 token，只应保存在私有 Sub-Store 配置中，不要提交到仓库或分享完整的脚本操作 URL。由于脚本参数位于 URL 片段中，请先对每个完整地址执行 `encodeURIComponent`。例如上面的普通订阅应写成：

`https%3A%2F%2Fsub.example.com%2Ftoken%2Fdownload%2FQcloud%3Ftarget%3DClashMeta`

文件脚本地址格式：

- 2-subscription（AB）：
  `https://raw.githubusercontent.com/Pililink/AirRules/refs/heads/main/clash/config/sub-store-fill-clash-providers.js#a=<A完整URL编码>&b=<B完整URL编码>#noCache`
- 2-subscription（AC）：
  `https://raw.githubusercontent.com/Pililink/AirRules/refs/heads/main/clash/config/sub-store-fill-clash-providers.js#a=<A完整URL编码>&c=<C完整URL编码>#noCache`
- 3-subscription（ABC）：
  `https://raw.githubusercontent.com/Pililink/AirRules/refs/heads/main/clash/config/sub-store-fill-clash-providers.js#a=<A完整URL编码>&b=<B完整URL编码>&c=<C完整URL编码>#noCache`
- base：
  `https://raw.githubusercontent.com/Pililink/AirRules/refs/heads/main/clash/config/sub-store-fill-clash-providers.js#sub=<完整URL编码>#noCache`

AC / ABC / AB 模板中的 A / B / C 机场全线路保持手动选择：`A全线路自选`、`B全线路自选`、`C全线路自选` 直接列出对应机场节点供自选；AC / ABC 模板另提供 `C-故障转移`（`fallback`）自动按订阅顺序选用 C 机场首个可用节点。

同一个 Sub-Store 文件只保留一个 Clash 模板来源；`base`、`2-subscription`（AB）、`2-subscription-ac`（AC）、`3-subscription`（ABC）需要分别建文件，避免多个完整 YAML 被拼接后产生重复顶层键。

### 3. 可选：注入 Tailscale 出站

机场订阅填完后，可以再给**同一个 Sub-Store 文件**追加独立脚本，把 Mihomo `type: tailscale` 节点写入 `proxies`，并放到 `🏠 家庭网络` 第一位。这不是 `proxy-providers` URL，也不会复用本机官方 Tailscale 客户端。

推荐地址（不带密钥）：

`https://raw.githubusercontent.com/Pililink/AirRules/refs/heads/main/clash/config/sub-store-add-tailscale-proxy.js#noCache`

常用参数：

- `ts_hostname` / `hostname`：Tailnet 设备名，默认 `mihomo-home`
- `ts_state_dir` / `state-dir`：本机 tsnet 状态目录，默认 `./tailscale`
- `ts_dialer_proxy` / `dialer-proxy`：控制面/DERP 出口，默认 `DIRECT`
- `ts_group` / `group`：挂载的策略组，默认 `🏠 家庭网络`
- `ts_auth_key` / `auth-key`：可选。仅私有 Sub-Store 使用；不填则首次命中时从 Mihomo 日志打开登录 URL

示例：

`https://raw.githubusercontent.com/Pililink/AirRules/refs/heads/main/clash/config/sub-store-add-tailscale-proxy.js#ts_hostname=mihomo-home&ts_dialer_proxy=DIRECT#noCache`

模板会优先把 `.ts.net` MagicDNS 域名交给 `🏠 家庭网络`；注入 Tailscale 出站后，由内嵌 tsnet 完成域名解析和连接。家中 Mac mini 仍需自行发布并批准子网路由后，Clash 才能访问家庭 LAN。不要把 `auth-key` 提交到公开仓库。

### 4. 可选：填充自建 AI 出口

四个 Clash 模板（base / AB / AC / ABC）内置 `AI出口` proxy-provider 以及两个策略组：

- `🛫 AI出口节点`：`fallback`，只收录 `AI出口` 订阅中的节点，多个节点时按订阅顺序取首个可用节点，失效自动切换下一个；位于 `🤖 人工智能` / `🧠 Claude` 首位作为默认
- `🔗 AI前置节点`：AI 出口节点的上游线路，通过 provider `override.dialer-proxy` 链式出站（SOCKS5 为明文协议，不宜从国内直连），建议选与出口同地区的线路；末尾 `🎯 全球直连` 表示出口节点不经前置直接连接（适合加密协议出口或境外网络环境）

在 Sub-Store 中新建一个只含该节点的订阅，把它的 ClashMeta 下载地址编码后传给独立脚本，追加在机场填充脚本之后：

`https://raw.githubusercontent.com/Pililink/AirRules/refs/heads/main/clash/config/sub-store-fill-ai-provider.js#ai=<AI订阅完整URL编码>#noCache`

参数：

- `ai` / `ai_url`：AI 出口订阅的完整 HTTP(S) 地址（需 `encodeURIComponent`）
- `ai_dialer_proxy` / `dialer-proxy`：可选，改写链式前置，须为模板中已有的策略组名（或 `DIRECT`），默认 `🔗 AI前置节点`
- `ai_provider` / `provider`：可选，provider 名称，默认 `AI出口`

未填 `ai` 时 `🛫 AI出口节点` 为 COMPATIBLE（等同直连），而它是 `🤖 人工智能` / `🧠 Claude` 的默认项，需在面板中将这两个组改选为其他线路。订阅地址可能含节点账号密码，只保存在私有 Sub-Store 中。

### 5. 完整示例：base 模板

base 只有一个机场 provider（`机场1`），各地区分组（`🇺🇸 美国节点` 等）按节点名从 `机场1` 中筛选。

1. 新增远程文件，地址：

   `https://raw.githubusercontent.com/Pililink/AirRules/refs/heads/main/clash/config/base-clash-ruleset.yaml`

2. 在同一个文件上依次添加文件脚本（① 必须放在最前，② ③ 顺序不限）：

   - ① 填充机场订阅（必填），`sub` 对应 `机场1`：

     `https://raw.githubusercontent.com/Pililink/AirRules/refs/heads/main/clash/config/sub-store-fill-clash-providers.js#sub=<机场订阅完整URL编码>#noCache`

   - ② 填充自建 AI 出口（可选），出口节点不经前置时追加 `&ai_dialer_proxy=DIRECT`：

     `https://raw.githubusercontent.com/Pililink/AirRules/refs/heads/main/clash/config/sub-store-fill-ai-provider.js#ai=<AI订阅完整URL编码>#noCache`

   - ③ 注入 Tailscale 出站（可选），写入 `🏠 Tailscale` 并放到 `🏠 家庭网络` 第一位：

     `https://raw.githubusercontent.com/Pililink/AirRules/refs/heads/main/clash/config/sub-store-add-tailscale-proxy.js#ts_hostname=mihomo-home&ts_dialer_proxy=DIRECT#noCache`

3. 复制该文件在 Sub-Store 中的下载地址（`https://<Sub-Store 地址>/<路径>/api/file/<文件名>`），导入 Clash Verge / Mihomo。

导入后在面板中确认：

- `🤖 人工智能` / `🧠 Claude`：默认 `🛫 AI出口节点`；未添加脚本 ② 时改选 `🇺🇸 美国节点` 等线路
- `🕹️ PSN 服务`：默认 `REJECT`（PSN 登录 / 商店 / 更新 / 联机全不可用）；要放行改选 `DIRECT`，要让 PSN 跟随游戏线路改选 `🎮 游戏服务`
- `🔗 AI前置节点`：选与出口同地区的线路
- `🏠 家庭网络`：添加脚本 ③ 后应为 `🏠 Tailscale`；模板内置家庭网段为 `192.168.31.0/24`、`192.168.100.0/24`，其他网段需自行修改模板规则

不需要家庭网络的设备可另建一份不添加脚本 ③ 的文件。订阅地址与 `ts_auth_key` 只保存在私有 Sub-Store 中。

#### 动态传参版（URL 参数传入单/多订阅）

如果不想为每个机场分别建 `base-*` 文件，可以只建 **1 个** Sub-Store 文件（来源仍为 `base-clash-ruleset.yaml`），脚本改挂：

`https://raw.githubusercontent.com/Pililink/AirRules/refs/heads/main/clash/config/sub-store-fill-base-query.js#noCache`

参数优先级为 **请求 URL query（`$options._req.query`）> `$options` > 脚本 `#...` 默认值**，支持 `/api/file/<文件名>` 与 `/share/file/<文件名>` 两种访问路径（URL 值均需先做 `encodeURIComponent`）：

- **单订阅**：
  `https://<Sub-Store 地址>/<路径>/api/file/base?sub=<订阅URL编码>`
- **多订阅聚合**（三种写法任选其一，自动克隆为 `机场1` / `机场2` / … 并合并进全部地区组的 `use`，默认加 `[机场1] ` / `[机场2] ` 节点前缀防重名）：
  - 重复参数：`?sub=<URL1编码>&sub=<URL2编码>`
  - `|` 分隔：`?sub=<URL1编码>|<URL2编码>`
  - 编号参数：`?sub1=<URL1编码>&sub2=<URL2编码>`
- **通过 Share 链接对外通用**（不暴露后端路径）：
  `https://<Sub-Store 地址>/share/file/base?token=<分享token>&sub=<订阅URL编码>`

可选参数：

- `names`（或 `name1` / `name2`）：自定义各 provider 名称（同时作为节点前缀），多个用 `|` 分隔，如 `&names=主机场|备用机场`（避免在名称中带「香港/日本/美国」等地区关键词，否则会被地区 `filter` 误命中）
- `prefix`：是否添加 `override.additional-prefix`，多订阅默认 `true`、单订阅默认 `false`，可传 `prefix=false` 关闭
- `ai` / `ai_dialer_proxy` / `ai_provider`：与 `sub-store-fill-ai-provider.js` 相同，按需填充自建 AI 出口；**未传入 `ai` 时默认自动移除空的 `AI出口` provider 及 `🛫 AI出口节点` / `🔗 AI前置节点` 分组**（`🤖 人工智能` 与 `🧠 Claude` 自动以 `🇺🇸 美国节点` 为首位，无需手动改选；如需保留空占位可传 `keep_ai=true`）

> 注意：不要使用 `?url=` 传订阅地址——Sub-Store 将 `url` 保留用于覆盖远程模板文件本身（`/share/file` 下会直接返回 400）。如需在客户端显示剩余流量，`/api/file` 链接可追加 Sub-Store 原生 `&subInfoUrl=<订阅URL编码>`（`/share/file` 禁用该参数）。

### 6. 可选：新增自定义分流分组

不改模板，在 Sub-Store 文件上追加脚本即可新增一个 `select` 策略组，并为它挂上一个或多个规则源（放在机场填充脚本之后；需要多个分组时重复添加该脚本）：

`https://raw.githubusercontent.com/Pililink/AirRules/refs/heads/main/clash/config/sub-store-add-rule-group.js#name=<分组名URL编码>&url=<规则源URL编码>#noCache`

参数：

- `name` / `group`：分组名称（必填），如 `📺 Twitch`；与已有分组重名时报错
- `url` / `urls`：规则源完整 HTTP(S) 地址（必填），多个用 `|` 分隔；可逐个 `encodeURIComponent` 后再用 `|` 连接
- `like`：复制候选的分组，默认 `🚀 节点选择`
- `before_group`：新分组插在哪个分组之前，默认 `🐟 漏网之鱼`（不存在时追加到末尾）
- `before_rule`：规则插在哪条规则之前（按前缀匹配），默认 `RULE-SET,proxy,`，即先于 `🪜 代理域名` 命中；`cn` 等直连规则仍优先
- `behavior` / `format`：默认按扩展名识别，`.yaml/.yml` 为 `yaml`、`.mrs` 为 `mrs`（behavior 默认 `domain`）、其他为 `text`；behavior 默认 `classical`
- `interval`：规则更新间隔（秒），默认 `86400`
- `no_resolve`：为 `true` 时规则追加 `,no-resolve`

每个规则源生成一个 `rg-<分组名ASCII部分>` rule-provider（多个时追加 `-1`、`-2`；分组名无 ASCII 字符时使用哈希；与已有 provider 重名时自动追加序号）。

同一文件可挂载多次该脚本，每次新增一个分组：后挂的脚本在前一个结果上继续追加，分组按挂载顺序排在 `before_group` 之前，规则也按挂载顺序排在 `before_rule` 之前（先挂的先命中）；`like` 也可以指定先挂的自定义分组。示例：新增 `📺 Twitch`，规则源为 blackmatrix7 Twitch：

`https://raw.githubusercontent.com/Pililink/AirRules/refs/heads/main/clash/config/sub-store-add-rule-group.js#name=%F0%9F%93%BA%20Twitch&url=https%3A%2F%2Fraw.githubusercontent.com%2Fblackmatrix7%2Fios_rule_script%2Fmaster%2Frule%2FClash%2FTwitch%2FTwitch_No_Resolve.yaml#noCache`
