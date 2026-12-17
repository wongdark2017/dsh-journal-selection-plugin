# dsh-journal-selection-plugin

给 [DeepSeek Harness](https://github.com/deepseek-ai)（DSH）用的**期刊筛选插件**：把 2025 中科院分区表（21,772 本）做成一个随叫随到的浮层面板，按**大类 / 影响因子 / 分区 / 相比 2023 的升降 / Top / 开放获取 / WoS 索引 / EI 收录 / 刊名关键词**筛选，并导出 CSV。

全部在本地表格上计算：**不调用模型、不联网、不写任何文件**（除了你点「导出 CSV」那一下）。

## 功能

- **入口**：侧栏底部（设置上方）的「期刊筛选」按钮，点开在应用上浮出面板；Esc / 点遮罩 / ✕ 关闭。
- **一句话说要求**：面板顶部输入框写中文或英文要求，回车即变成筛选条件：
  - 分区：`2区以上`、`1-2区`、`一二区`、`Q1 Q2`、`不要1区`
  - 升降：`升级`、`降级`、`持平`、`新增`（对比 2023）
  - 影响因子：`IF>5`、`影响因子5分以上`、`5分以上`、`if 3-8`、`IF<2`
  - 学科：`材料`、`医学`、`工程`、`社科`、`综合类`、`农林`、`计算机`…（对应 21 个中科院大类）
  - 小类：`小类:法学`、`小类=law`、`minor:能源与燃料`（小类名支持中英文，模糊匹配）
  - 出版社：`出版社:Elsevier`、`出版社=wiley`、`publisher:mdpi`
  - EI：`EI`、`EI 非SCI`、`非SCI的EI`、`EI但非SCIE`
  - Top / OA：`top`、`非OA`、`no OA`、`开源`
  - WoS：`SCIE`、`sci`、`SSCI`、`ESCI`、`AHCI`
  - EI：`EI`、`EI收录`、`compendex`、`非EI`、`不是EI`
  - 刊名：`刊名含 energy`、`排除 review`、`-review`
- **大类 + 小类两级选择**：21 个大类；选中大类后，小类列表自动收窄到该大类下的 254 个中相关的那部分，**小类可用搜索框直接找**（输入「法学」「能源与燃料」「law」），可多选。
- **不在2025分区**：分区行末尾的标签，筛出 EI 名单里 2025 分区表没有收录的 **929 本**（无分区/IF/大类/WoS，EI=是）；要求框写 `不在2025分区`。
- **EI 收录**：Compendex 4,480 本（含 929 本不在分区表的）；「非SCI」一键筛出其中未被 SCIE 收录的 **755 本**（仅限分区表内）（EI 但不占 SCI 名额），也可单独看全部 EI。
- **出版社**：3,506 家（Elsevier 2,303 本、Taylor & Francis 1,732、Springer 1,588、Wiley 1,429、SAGE 899…），可搜索、可多选，候选按当前大类/小类范围内的数量排序；每行第二行右侧显示出版社，CSV 也有该列。
- **出版社国家**：新增一行，印度（31 家出版社，178 本）与泰国（8 家，15 本）一键筛选；也可直接在出版社搜索框输入「印度」「泰国」「india」「thailand」。国家数据来自 OpenAlex publishers 的 country_codes。
  搜索认缩写与别名：`mdpi` → Multidisciplinary Digital Publishing Institute、`plos`、`bmc`、`oup`、`rsc`、`lww`、`t&f`、`acs`、`ieee` 等都能直接命中（缩写按整词匹配，`oup` 不会误中 `group`）。
- **也可以纯手点**：大类、小类、分区、升降、Top、OA、IF 区间、WoS 索引、EI 收录各一行标签/输入框。
- **排序**：分区优先 / 影响因子 高→低 / 影响因子 低→高 / 刊名 / 变化幅度；点表头「影响因子」也能切换升降序。
- **导出 CSV**：期刊名、2025 分区、2023 分区、变化、影响因子、Top、Open Access、中科院大类、WoS 索引、EI 收录（UTF-8 BOM，Excel 直接打开）。表格只渲染前 300 条，CSV 是全量。

## 安装

方式一（本地目录，推荐）：

```bash
git clone git@github.com:wongdark2017/dsh-journal-selection-plugin.git
```

然后在 DSH 的「插件」页 →「添加插件」→ 选择这个目录；或让 Agent 执行 `plugin_manager` 的 `install_bundle`，`target` 传该目录的绝对路径。

安装后 bundle 名为 `@local/cas-journal-filter`（本地安装名）。客户端改动刷新页面生效；`data/journals.json` 换文件后 Host 会按 mtime 自动重载，不需要重启。

## 数据

| 内容 | 来源 | 覆盖 |
|---|---|---|
| 2025 分区、2023 分区、Top、Open Access | 2025 中科院分区表（用户提供的 `2025中科院分区表完整版附2023vs2025对比版.xlsx`） | 21,772 / 21,772 |
| **EI（Compendex）** | Elsevier 公布的 Compendex Source List，2024-11-01 版，按 ISSN 匹配（标题兜底），剔除 DISCONTINUED | 4,480 / 22,701（含 929 本分区表未收录）；分区表内未被 SCIE 收录 755 |
| **出版社** | OpenAlex `host_organization_name`，按 ISSN 匹配 | 20,271 / 22,701（含分区表外 929 本），3,506 家 |
| **出版社国家** | OpenAlex publishers `country_codes`（仅取 IN/TH） | 印度 31 家 / 178 本；泰国 8 家 / 15 本 |
| 中科院大类、**小类**、WoS 索引、2024 JCR 影响因子 | 公开流通的 2025 分区表合并数据（`FQBJCR2025-UTF8.csv` + ShowJCR 的 `JCR2024-UTF8.csv`） | 大类 21,772；小类 21,772（254 个，最多 6 个/本）；IF 20,872（95.9%） |
| **EI 收录** | Elsevier `COMPENDEX_Source-list-082026.xlsx`：`SERIALS` 表的 Journal / Trade Journal（4,792 条）+ `CHINESE JRS on SERIALS LIST`（384 条，含 2026 年收录状态） | 3,391 / 21,772（15.6%） |

- 两张表的刊名 **100% 对得上**，分区逐条核对 **0 处不一致**。
- 出版社是 **OpenAlex 的 host organization**：学协会刊常显示为学协会本身（如 Science → AAAS、Nature → Nature Portfolio），未匹配到的为空。
- 影响因子是 **Clarivate JCR 2024**（2025 年 6 月发布）；未被 JCR 收录的 900 本显示「—」，一旦设置 IF 边界就会被排除。
- WoS 索引共 4 类（可多选，并集）：SCIE 9,426 / SSCI 3,525 / ESCI 8,217 / AHCI 1,742；4 本无索引。
- EI 只按**刊名**匹配：分区表不带 ISSN，而 Compendex 表只有 ISSN，两边唯一的共同字段是刊名。匹配规则是「规范化后完全相同」，外加两条窄规则（`Computers & Graphics-UK` 这类分区表去重后缀、`AAC: …` 这类 Compendex 前置缩写）。**不做模糊匹配** —— `Polymer`/`Polymers`、`Fuel`/`Fuels`、`Journal of Optics (United Kingdom)`/`Journal of Optics-India` 都是不同的刊，模糊匹配只会造出假的 EI 标记。代价是漏标：4,792 条 Journal/Trade Journal 里有 1,420 条刊名在分区表找不到同名条目（多数是只被 EI 收录、不进 WoS 的刊，这类本来也不在分区表里），其余是写法差异漏标。宁可漏，不错。
- `SERIALS` 里的 Book Series（1,059 条）和 `NON-SERIALS`（会议录/图书）不计入：它们是 EI 收录的丛书/会议，不是期刊。
- **合规提示**：分区表与 JCR 的版权归中国科学院文献情报中心与 Clarivate 所有；Compendex 源刊表归 Elsevier 所有（其 `DISCLAIMER` 工作表对使用与再分发有单独条款，商用前务必自行确认）。本仓库内的 `data/journals.json` 只是**便于个人科研使用的离线副本**，仅供个人研究参考；商业用途或再分发前请自行确认授权。不使用这些数据时删掉 `data/` 并自行生成即可（见下）。

### 换成自己的表

`data/journals.json` 是紧凑编码的单一 JSON，字段：

| 字段 | 说明 |
|---|---|
| `names` | 期刊名，`\n` 连接 |
| `q25` / `q23` | 2025 / 2023 分区，每行一个字符 `1`–`4`；`0` 表示 2023 未收录 |
| `flags` | 每行 2 个字符：Top、Open Access（`1`/`0`） |
| `field` | 每行 1 个字符，大类下标（`A` = 0）或 `.` = 未知 |
| `minor` | 每行一串 2 字符的 base36 小类下标（可多个），行与行之间用 `\|` 分隔；空串 = 无小类 |
| `minorNames` | 小类表，`{zh,en}`，254 项 |
| `pub` | 每行 3 个字符的 base36 出版社下标（`---` = 未知） |
| `ei` | 每行 1 个字符，`1` = Compendex 收录 |
| `publishers` | 出版社名表，3,158 项 |
| `pubSearch` | 每家的搜索文本（小写名 + 缩写 + 别名），与 `publishers` 等长 |
| `if` | 每行 3 个字符的 base36，表示影响因子 ×10（`000` = 无 IF） |
| `wos` | 每行 1 个字符，base36 的 `wosNames` 下标 |
| `ei` | 每行 1 个字符，`1` = 被 Compendex 收录、`0` = 未收录 |
| `eiCount` | `ei` 里 `1` 的个数（3,391），解码时不依赖它，只做校验 |
| `eiSource` | EI 数据来源与版本日期，面板不显示 |
| `fields` / `wosNames` | 大类表（`{zh,en}`）与 WoS 标记表 |

`count` 必须与 `names` 的行数一致。

## 示例

| 你在要求框里写 | 得到 |
|---|---|
| `法学` | 大类=社会学 的 2,038 本（法学期刊在中科院表里归入社会学大类） |
| `小类:法学` | 精确的 **427 本** 法学小类期刊（Q1 9 / Q2 36 / Q3 77 / Q4 305） |
| `小类:法学 2区以上` | 法学小类里 Q1–Q2 的 45 本 |
| `材料 IF>10 SCIE` | 材料科学大类、IF ≥ 10、被 SCIE 收录 |
| `出版社:Elsevier 小类:法学` | Elsevier 出版的法学小类期刊（4 本） |
| `印度` / `出版社国家:印度` | 印度出版社的 178 本期刊 |
| `泰国` / `出版社国家:泰国` | 泰国出版社的 15 本期刊 |
| `EI 非SCI` | EI 收录但未被 SCIE 收录的 **755 本** |
| `2区以上 非OA 升级 energy` | Q1–Q2、非 OA、2025 相比 2023 升级、刊名含 energy |
| `EI 2区以上 非OA` | 同时被 EI 收录、Q1–Q2、非 OA 的刊 |
| `材料 EI SCIE` | 材料科学大类里**既**被 EI 又被 SCIE 收录的刊 |

## 重建 EI 标记

`data/journals.json` 里的 EI 列由 `tools/build-ei-flags.py` 生成（需要 Elsevier 的 Compendex Source List xlsx 与带 ISSN 的分区表源文件）：

```bash
python3 tools/build-ei-flags.py --xlsx Compendex_Source_List.xlsx \
    --source cas-source.json.gz --data data/journals.json --report tools/ei-matches.csv
```

`tools/ei-matches.csv` 是逐条匹配结果（CAS 刊名、Compendex 刊名、匹配方式），可用于复核。

EI 名单里没被 2025 分区表收录的期刊（929 本）由 `tools/add-ei-unlisted.py` 追加（在跑完上面的 EI 标记之后）：

```bash
python3 tools/add-ei-unlisted.py --xlsx Compendex_Source_List.xlsx \
    --source cas-source.json.gz --data data/journals.json
```

这些行 2025/2023 分区为 `0`（显示「—」），没有 IF / 大类 / 小类 / WoS，EI 标为是，出版社取自 Compendex 表。

## 开发

```bash
node --check client.js && node --check index.js
node test/logic.mjs   # 解码 / 需求解析 / 筛选 / 排序 / 大类·小类·EI（对真实数据）
node test/host.mjs    # 数据路由：GET/HEAD/405、缓存与惰性读取

# 重新生成 EI 列（需要 openpyxl）
python3 tools/build-ei-flags.py --xlsx ~/Downloads/COMPENDEX_Source-list-082026.xlsx \
  --report tools/ei-matches.csv
```

`client.js` 是自包含的浏览器模块（`window.__ModuleLoader__` 的 `factory(require)` 形式，React 由宿主提供，无 JSX、无构建步骤）；`index.js` 是 Host 半，只注册一个只读资源路由 `/cas-journal-filter/data.json`。

## 目录

```
client.js          浮层面板 + 需求解析 + 筛选排序 + CSV
tools/build-ei-flags.py  Compendex 源刊表 -> data/journals.json 的 `ei` 列
tools/ei-matches.csv     匹配明细（分区表刊名 / EI 刊名 / 匹配强度 / ISSN），用于核对
index.js           Host 半：只读数据路由（mtime 感知缓存）
cordis.patch.yml   bundle 的 loader patch（插入一行）
locale/{en,zh}.json 插件页的标题与说明
icon.svg           图标
data/journals.json 21,772 本的紧凑数据
test/              纯 Node 测试
```

## License

MIT（见 `LICENSE`）。数据部分见上方「合规提示」。
