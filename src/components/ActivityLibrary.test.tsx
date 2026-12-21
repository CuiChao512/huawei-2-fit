import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ActivityLibrary } from "./ActivityLibrary";
import { makeSummary } from "../test/fixtures";

vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({
    count,
    getItemKey,
  }: {
    count: number;
    getItemKey?: (index: number) => unknown;
  }) => ({
    getTotalSize: () => count * 84,
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({
        index,
        start: index * 84,
        size: 84,
        key: getItemKey?.(index) ?? index,
      })),
    scrollToOffset: vi.fn(),
  }),
}));

function renderLibrary(overrides: Partial<Parameters<typeof ActivityLibrary>[0]> = {}) {
  const activities = [
    makeSummary("a"),
    makeSummary("b", {
      sportName: "户外骑行",
      sportKey: "cycling",
      sportId: 3,
      distanceM: 32_860,
    }),
  ];
  const props: Parameters<typeof ActivityLibrary>[0] = {
    activities,
    visibleActivities: activities,
    activeId: "a",
    selectedIds: new Set(["a"]),
    search: "",
    sportFilter: "all",
    filterCounts: {
      all: 2,
      running: 1,
      cycling: 1,
      swimming: 0,
      walking: 0,
      hiking: 0,
      fitness: 0,
      other: 0,
    },
    conversionResults: {},
    totalDistance: "42.86 km",
    hasImportReport: true,
    issueCount: 0,
    onSearchChange: vi.fn(),
    onSportFilterChange: vi.fn(),
    onActivate: vi.fn(),
    onToggleSelect: vi.fn(),
    onSelectVisible: vi.fn(),
    onClearSelection: vi.fn(),
    onOpenConvert: vi.fn(),
    onOpenReport: vi.fn(),
    onResetFilters: vi.fn(),
    ...overrides,
  };
  const result = render(<ActivityLibrary {...props} />);
  return { ...result, props };
}

describe("ActivityLibrary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("opens an activity while the checkbox remains independent", async () => {
    const user = userEvent.setup();
    const { props } = renderLibrary();

    await user.click(screen.getByRole("button", { name: /^户外跑步/ }));
    expect(props.onActivate).toHaveBeenCalledWith("a");

    await user.click(screen.getByRole("checkbox", { name: "选择 户外骑行" }));
    expect(props.onToggleSelect).toHaveBeenCalledWith("b", true);
    expect(props.onActivate).toHaveBeenCalledTimes(1);
  });

  it("forwards search, sport filter, select-all and conversion actions", async () => {
    const user = userEvent.setup();
    const { props } = renderLibrary();

    await user.type(screen.getByRole("textbox", { name: "搜索活动" }), "骑");
    expect(props.onSearchChange).toHaveBeenLastCalledWith("骑");

    await user.click(screen.getByRole("button", { name: /^骑行/ }));
    expect(props.onSportFilterChange).toHaveBeenCalledWith("cycling");

    await user.click(screen.getByRole("checkbox", { name: "全选当前" }));
    expect(props.onSelectVisible).toHaveBeenCalledWith(true);

    await user.click(screen.getByRole("button", { name: /转为 FIT/ }));
    expect(props.onOpenConvert).toHaveBeenCalledTimes(1);
  });

  it("shows the converted badge and report trigger", async () => {
    renderLibrary({
      conversionResults: {
        a: {
          id: "a",
          sourceName: "a.json",
          sportName: "户外跑步",
          startMs: 0,
          utcOffsetMin: 0,
          success: true,
          path: "/tmp/a.fit",
          error: null,
        },
      },
      issueCount: 2,
    });
    expect(screen.getByLabelText("已转换为 FIT")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "查看导入报告" })).toHaveTextContent("2");
  });
});
