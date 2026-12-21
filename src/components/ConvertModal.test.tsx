import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConfigProvider } from "antd";

import { ConvertModal } from "./ConvertModal";
import { makeSummary } from "../test/fixtures";
import type { ConvertReport } from "../types";

vi.mock("../lib/api", () => ({
  pickOutputFolder: vi.fn().mockResolvedValue("/tmp/huawei-fit"),
}));

import { pickOutputFolder } from "../lib/api";

function renderModal(overrides: Partial<Parameters<typeof ConvertModal>[0]> = {}) {
  const activities = [makeSummary("a"), makeSummary("b")];
  const report: ConvertReport = {
    outputDir: "/tmp/out",
    succeeded: 1,
    failed: 0,
    items: [
      {
        id: "a",
        sourceName: "a.json",
        sportName: "户外跑步",
        startMs: activities[0].startMs,
        utcOffsetMin: 480,
        success: true,
        path: "/tmp/out/a.fit",
        error: null,
      },
    ],
  };
  const props: Parameters<typeof ConvertModal>[0] = {
    open: true,
    activities,
    selectedIds: new Set(["a"]),
    outputDir: "/tmp/out",
    convertProgress: null,
    onOutputDirChange: vi.fn(),
    onClose: vi.fn(),
    onRun: vi.fn().mockResolvedValue(report),
    onReveal: vi.fn(),
    ...overrides,
  };
  const result = render(
    <ConfigProvider button={{ autoInsertSpace: false }}>
      <ConvertModal {...props} />
    </ConfigProvider>,
  );
  return { ...result, props, report };
}

describe("ConvertModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("defaults to selected activities and lets the folder be changed", async () => {
    const user = userEvent.setup();
    const { props } = renderModal({ outputDir: "" });
    expect(screen.getByText("已选 1 项")).toBeInTheDocument();
    expect(screen.getByText("全部 2 项")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /选择保存 FIT 的位置/ }));
    await waitFor(() => expect(pickOutputFolder).toHaveBeenCalledTimes(1));
    expect(props.onOutputDirChange).toHaveBeenCalledWith("/tmp/huawei-fit");
  });

  it("converts the selected activity and lists the written file", async () => {
    const user = userEvent.setup();
    const { props } = renderModal();

    await user.click(screen.getByRole("button", { name: "转换 1 项" }));
    await waitFor(() =>
      expect(props.onRun).toHaveBeenCalledWith(["a"], "/tmp/out"),
    );
    expect(await screen.findByRole("heading", { name: "转换完成" })).toBeInTheDocument();
    expect(await screen.findByText("a.fit")).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: "在文件夹中显示" }).length,
    ).toBeGreaterThanOrEqual(1);
  });

  it("switches the scope to all activities", async () => {
    const user = userEvent.setup();
    const { props } = renderModal();

    await user.click(screen.getByText("全部 2 项"));
    await user.click(screen.getByRole("button", { name: "转换 2 项" }));
    await waitFor(() =>
      expect(props.onRun).toHaveBeenCalledWith(["a", "b"], "/tmp/out"),
    );
  });
});
