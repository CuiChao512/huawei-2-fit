import { Button } from "antd";
import {
  ArrowRight,
  FileUp,
  FolderOpen,
  Route,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

const STEPS = [
  {
    number: "01",
    title: "申请并下载数据",
    text: "在华为运动健康的隐私中心申请数据，下载后解压 ZIP。",
  },
  {
    number: "02",
    title: "导入解压后的文件夹",
    text: "无需手动挑选文件，会自动寻找其中的运动 JSON。",
  },
  {
    number: "03",
    title: "浏览，然后批量转换",
    text: "查看轨迹与时间序列，选中多条活动一次生成 FIT。",
  },
];

export function EmptyState({
  busy,
  onImportFiles,
  onImportFolder,
}: {
  busy: boolean;
  onImportFiles: () => void;
  onImportFolder: () => void;
}) {
  return (
    <section className="empty-state">
      <div className="empty-copy">
        <div className="eyebrow">
          <span className="eyebrow-dot" />
          HUAWEI HEALTH · JSON → FIT
        </div>
        <h1 className="empty-title">
          把每一次运动，
          <br />
          <span>变成可用的数据。</span>
        </h1>
        <p className="empty-lead">
          批量浏览华为隐私中心导出的运动记录，再把它们转换成标准的 FIT
          文件。轨迹、心率与配速都留在你的电脑里。
        </p>

        <div className="empty-actions">
          <Button
            type="primary"
            size="large"
            className="btn-ink"
            icon={<FileUp size={18} />}
            onClick={onImportFiles}
            disabled={busy}
          >
            选择 JSON 文件
          </Button>
          <Button
            size="large"
            className="btn-paper"
            icon={<FolderOpen size={18} />}
            onClick={onImportFolder}
            disabled={busy}
          >
            导入文件夹
          </Button>
        </div>

        <div className="empty-privacy">
          <ShieldCheck size={15} />
          文件只在本机解析，不会上传到任何服务器
        </div>

        <div className="steps">
          {STEPS.map((step) => (
            <div className="step" key={step.number}>
              <span className="step-number">{step.number}</span>
              <div>
                <strong>{step.title}</strong>
                <p>{step.text}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="empty-art" aria-hidden="true">
        <div className="art-blob art-blob-one" />
        <div className="art-blob art-blob-two" />
        <div className="art-sheet art-sheet-back">
          <div className="sheet-line sheet-line-long" />
          <div className="sheet-line" />
          <div className="sheet-bars">
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
        </div>
        <div className="art-sheet art-sheet-front">
          <div className="art-card-top">
            <div>
              <span className="art-kicker">MORNING RUN</span>
              <strong>晨间跑步</strong>
            </div>
            <span className="art-ready">
              <Sparkles size={13} />
              FIT READY
            </span>
          </div>
          <svg
            className="art-route"
            viewBox="0 0 420 230"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <linearGradient id="art-route-gradient" x1="56" y1="190" x2="364" y2="50" gradientUnits="userSpaceOnUse">
                <stop stopColor="#d7ff74" />
                <stop offset="1" stopColor="#ffbe8f" />
              </linearGradient>
              <pattern id="art-grid" width="26" height="26" patternUnits="userSpaceOnUse">
                <circle cx="1.5" cy="1.5" r="1.2" fill="rgba(255,255,255,0.12)" />
              </pattern>
            </defs>
            <rect x="0.5" y="0.5" width="419" height="229" rx="22" fill="url(#art-grid)" />
            <path
              d="M66 190 C 110 192 132 140 164 142 C 205 145 200 82 254 86 C 294 88 290 130 322 104 C 345 86 344 63 365 51"
              stroke="rgba(255,255,255,0.13)"
              strokeWidth="17"
              strokeLinecap="round"
            />
            <path
              d="M66 190 C 110 192 132 140 164 142 C 205 145 200 82 254 86 C 294 88 290 130 322 104 C 345 86 344 63 365 51"
              stroke="url(#art-route-gradient)"
              strokeWidth="5.5"
              strokeLinecap="round"
            />
            <circle cx="66" cy="190" r="12" fill="#d7ff74" stroke="#141a17" strokeWidth="4" />
            <circle cx="365" cy="51" r="12" fill="#ff7a4a" stroke="#fffaf0" strokeWidth="4" />
          </svg>
          <div className="art-metrics">
            <div>
              <span>距离</span>
              <strong>10.42 <small>km</small></strong>
            </div>
            <div>
              <span>时长</span>
              <strong>56:18</strong>
            </div>
            <div>
              <span>平均配速</span>
              <strong>5'24" <small>/km</small></strong>
            </div>
          </div>
        </div>

        <div className="art-float art-float-top">
          <span className="float-icon">
            <Route size={16} />
          </span>
          <div>
            <strong>12 条活动</strong>
            <span>已准备好浏览</span>
          </div>
        </div>
        <div className="art-float art-float-bottom">
          <span className="float-pulse" />
          <span>心率 · 轨迹 · 配速</span>
          <ArrowRight size={14} />
        </div>
      </div>
    </section>
  );
}
