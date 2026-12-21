import { Drawer } from "antd";
import {
  CheckCircle2,
  FileText,
  Info,
  TriangleAlert,
} from "lucide-react";

import type { ImportIssue, ImportSummary } from "../types";

function baseName(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

export function ImportDrawer({
  open,
  summary,
  issues,
  onClose,
}: {
  open: boolean;
  summary: ImportSummary | null;
  issues: ImportIssue[];
  onClose: () => void;
}) {
  return (
    <Drawer
      open={open}
      onClose={onClose}
      size={500}
      title={
        <div className="drawer-title">
          <span className="drawer-title-icon">
            <FileText size={18} />
          </span>
          <div>
            <strong>导入报告</strong>
            <span>本次导入的文件与解析情况</span>
          </div>
        </div>
      }
      rootClassName="report-drawer"
    >
      {summary && (
        <div className="report-stats">
          <div>
            <span>读取 JSON</span>
            <strong>{summary.filesScanned}</strong>
          </div>
          <div>
            <span>新增活动</span>
            <strong>{summary.added}</strong>
          </div>
          <div>
            <span>替换活动</span>
            <strong>{summary.replaced}</strong>
          </div>
          <div>
            <span>非运动 JSON</span>
            <strong>{summary.filesIgnored}</strong>
          </div>
        </div>
      )}

      {issues.length === 0 ? (
        <div className="report-clean">
          <span>
            <CheckCircle2 size={22} />
          </span>
          <div>
            <strong>没有发现解析问题</strong>
            <p>读取到的运动记录已全部加入活动库。</p>
          </div>
        </div>
      ) : (
        <>
          <div className="report-section-head">
            <div>
              <span className="eyebrow-mini">ISSUES</span>
              <h4>需要留意的文件</h4>
            </div>
            <span className="issue-count">
              <TriangleAlert size={13} />
              {issues.length}
            </span>
          </div>
          <div className="issue-list">
            {issues.map((issue, index) => (
              <div className="issue-card" key={`${issue.path}-${index}`}>
                <div className="issue-file">
                  <FileText size={15} />
                  <span title={issue.path}>{baseName(issue.path)}</span>
                </div>
                <p>{issue.reason}</p>
                <code title={issue.path}>{issue.path}</code>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="drawer-note">
        <Info size={15} />
        <p>
          如果拿到的是隐私中心下载的压缩包，请先解压，再直接选择解压后的文件夹。
          本工具不会尝试解压受密码保护的 ZIP。
        </p>
      </div>
    </Drawer>
  );
}
