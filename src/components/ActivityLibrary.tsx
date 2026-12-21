import { useEffect, useRef } from "react";
import { Button, Checkbox, Input } from "antd";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  Check,
  FileDown,
  FileText,
  FolderOpen,
  Search,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";

import {
  formatCompactDistance,
  formatDuration,
  formatLocalShortDate,
  formatLocalTime,
} from "../lib/format";
import {
  getSportTheme,
  SPORT_FILTERS,
  type SportFilter,
} from "../lib/sport";
import { useThemeMode } from "../theme-context";
import type {
  ActivitySummary,
  ConvertItem,
} from "../types";
import { SportGlyph } from "./SportGlyph";

const ROW_HEIGHT = 84;

export function ActivityLibrary({
  activities,
  visibleActivities,
  activeId,
  selectedIds,
  search,
  sportFilter,
  filterCounts,
  conversionResults,
  totalDistance,
  hasImportReport,
  issueCount,
  onSearchChange,
  onSportFilterChange,
  onActivate,
  onToggleSelect,
  onSelectVisible,
  onClearSelection,
  onOpenConvert,
  onOpenReport,
  onResetFilters,
}: {
  activities: ActivitySummary[];
  visibleActivities: ActivitySummary[];
  activeId: string | null;
  selectedIds: Set<string>;
  search: string;
  sportFilter: SportFilter;
  filterCounts: Record<SportFilter, number>;
  conversionResults: Record<string, ConvertItem>;
  totalDistance: string;
  hasImportReport: boolean;
  issueCount: number;
  onSearchChange: (value: string) => void;
  onSportFilterChange: (filter: SportFilter) => void;
  onActivate: (id: string) => void;
  onToggleSelect: (id: string, checked: boolean) => void;
  onSelectVisible: (checked: boolean) => void;
  onClearSelection: () => void;
  onOpenConvert: () => void;
  onOpenReport: () => void;
  onResetFilters: () => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const { mode } = useThemeMode();
  const virtualizer = useVirtualizer({
    count: visibleActivities.length,
    getScrollElement: () => listRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 7,
    getItemKey: (index) => visibleActivities[index]?.id ?? index,
  });

  useEffect(() => {
    listRef.current?.scrollTo({ top: 0 });
  }, [search, sportFilter]);

  const visibleIds = visibleActivities.map((activity) => activity.id);
  const selectedVisibleCount = visibleIds.filter((id) => selectedIds.has(id)).length;
  const allVisibleSelected =
    visibleIds.length > 0 && selectedVisibleCount === visibleIds.length;
  const someVisibleSelected =
    selectedVisibleCount > 0 && selectedVisibleCount < visibleIds.length;
  const chips = SPORT_FILTERS.filter(
    (filter) =>
      filter.key === "all" ||
      filter.key === sportFilter ||
      (filterCounts[filter.key] ?? 0) > 0,
  );

  return (
    <aside className="library-panel">
      <div className="library-head">
        <div>
          <div className="eyebrow-mini">LIBRARY</div>
          <h2>活动库</h2>
        </div>
        {hasImportReport && (
          <button
            type="button"
            className={`report-trigger ${issueCount > 0 ? "has-issues" : ""}`}
            onClick={onOpenReport}
            title="查看导入报告"
            aria-label="查看导入报告"
          >
            {issueCount > 0 ? <TriangleAlert size={17} /> : <FileText size={17} />}
            {issueCount > 0 && <span>{issueCount}</span>}
          </button>
        )}
      </div>
      <p className="library-sub">
        {activities.length > 0
          ? `${activities.length} 条运动 · 累计 ${totalDistance}`
          : "导入后，每一次运动都会陈列在这里"}
      </p>

      {activities.length > 0 && (
        <>
          <Input
            className="library-search"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="搜索运动、文件名或日期"
            prefix={<Search size={16} />}
            allowClear
            size="large"
            aria-label="搜索活动"
          />

          <div className="filter-chips" role="group" aria-label="按运动类型筛选">
            {chips.map((filter) => (
              <button
                type="button"
                key={filter.key}
                className={`filter-chip ${sportFilter === filter.key ? "is-active" : ""}`}
                aria-pressed={sportFilter === filter.key}
                onClick={() => onSportFilterChange(filter.key)}
              >
                {filter.label}
                <span>{filterCounts[filter.key] ?? 0}</span>
              </button>
            ))}
          </div>

          <div className="list-toolbar">
            <Checkbox
              checked={allVisibleSelected}
              indeterminate={someVisibleSelected}
              disabled={visibleIds.length === 0}
              onChange={(event) => onSelectVisible(event.target.checked)}
            >
              全选当前
            </Checkbox>
            <span className="list-count">
              {visibleActivities.length === activities.length
                ? `${activities.length} 条`
                : `${visibleActivities.length} / ${activities.length} 条`}
            </span>
          </div>

          {visibleActivities.length > 0 ? (
            <div className="activity-list" ref={listRef} role="list" aria-label="活动列表">
              <div
                className="activity-list-inner"
                style={{ height: `${virtualizer.getTotalSize()}px` }}
              >
                {virtualizer.getVirtualItems().map((virtualItem) => {
                  const activity = visibleActivities[virtualItem.index];
                  const theme = getSportTheme(activity.sportKey, mode);
                  const result = conversionResults[activity.id];
                  const isActive = activeId === activity.id;
                  const distance = formatCompactDistance(activity.distanceM);
                  return (
                    <div
                      key={activity.id}
                      role="listitem"
                      className="activity-virtual"
                      style={{
                        transform: `translateY(${virtualItem.start}px)`,
                        height: `${virtualItem.size}px`,
                      }}
                    >
                      <div
                        className={`activity-row ${isActive ? "is-active" : ""} ${
                          selectedIds.has(activity.id) ? "is-selected" : ""
                        }`}
                        title={activity.sourceName}
                      >
                        <Checkbox
                          className="activity-check"
                          checked={selectedIds.has(activity.id)}
                          onChange={(event) =>
                            onToggleSelect(activity.id, event.target.checked)
                          }
                          aria-label={`选择 ${activity.sportName}`}
                        />
                        <button
                          type="button"
                          className="activity-open"
                          onClick={() => onActivate(activity.id)}
                          aria-current={isActive ? "true" : undefined}
                        >
                          <span
                            className="sport-avatar"
                            style={{ background: theme.soft, color: theme.color }}
                          >
                            <SportGlyph sportKey={activity.sportKey} size={19} />
                          </span>
                          <span className="row-body">
                            <span className="row-title-line">
                              <strong>{activity.sportName}</strong>
                              <span className="row-flags">
                                {activity.warningCount > 0 && (
                                  <TriangleAlert
                                    size={13}
                                    aria-label={`${activity.warningCount} 条解析提示`}
                                  />
                                )}
                                {result?.success && (
                                  <span
                                    className="row-converted"
                                    title="已转换为 FIT"
                                    aria-label="已转换为 FIT"
                                  >
                                    <Check size={11} strokeWidth={3} />
                                  </span>
                                )}
                                {result && !result.success && (
                                  <span
                                    className="row-failed"
                                    title={result.error ?? "转换失败"}
                                    aria-label="转换失败"
                                  />
                                )}
                              </span>
                            </span>
                            <span className="row-meta">
                              <span>
                                {formatLocalShortDate(activity.startMs, activity.utcOffsetMin)}{" "}
                                {formatLocalTime(activity.startMs, activity.utcOffsetMin)}
                              </span>
                              <span>
                                {distance} · {formatDuration(activity.durationMs)}
                              </span>
                            </span>
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="library-empty">
              <span className="empty-mark">
                <FolderOpen size={22} />
              </span>
              <strong>没有符合条件的活动</strong>
              <p>换个关键词，或者清除筛选条件。</p>
              <button type="button" className="text-button" onClick={onResetFilters}>
                清除筛选
              </button>
            </div>
          )}
        </>
      )}

      {activities.length === 0 && (
        <div className="library-empty library-empty-initial">
          <span className="empty-mark">
            <FolderOpen size={22} />
          </span>
          <strong>活动库还是空的</strong>
          <p>导入单个 JSON，或直接选择解压后的整个文件夹。</p>
        </div>
      )}

      <div className="library-bottom">
        {selectedIds.size > 0 && (
          <div className="selection-bar">
            <div className="selection-copy">
              <strong>{selectedIds.size}</strong> 项已选中
              <button type="button" onClick={onClearSelection}>
                清除
              </button>
            </div>
            <Button
              type="primary"
              className="btn-ink btn-compact"
              icon={<FileDown size={15} />}
              onClick={onOpenConvert}
            >
              转为 FIT
            </Button>
          </div>
        )}
        <div className="library-foot">
          <ShieldCheck size={13} />
          本地处理 · 数据不离开这台电脑
        </div>
      </div>
    </aside>
  );
}
