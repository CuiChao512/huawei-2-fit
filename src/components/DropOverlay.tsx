import { FileUp } from "lucide-react";

export function DropOverlay() {
  return (
    <div className="drop-overlay" aria-hidden="true">
      <div className="drop-card">
        <span className="drop-icon">
          <FileUp size={30} />
        </span>
        <strong>松开鼠标，导入运动文件</strong>
        <p>支持单个 JSON、多个文件或整个文件夹</p>
      </div>
    </div>
  );
}
