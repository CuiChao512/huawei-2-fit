import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";

import { makeDetail } from "../test/fixtures";
import { ActivitySupplements } from "./ActivitySupplements";

describe("ActivitySupplements", () => {
  it("renders nothing when an activity has no splits or recovery heart rate", () => {
    const { container } = render(<ActivitySupplements detail={makeDetail()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders normalized splits including the shorter final segment", () => {
    const detail = makeDetail("splits", {
      splits: [
        {
          index: 1,
          distanceM: 1000,
          durationMs: 600_000,
          paceSecPerKm: 600,
          avgHeartRate: 150,
          avgCadence: 170,
          avgStrideLengthCm: 90,
          ascentM: 50,
          descentM: 10,
        },
        {
          index: 2,
          distanceM: 211.03,
          durationMs: 130_000,
          paceSecPerKm: 616,
          avgHeartRate: 154,
          avgCadence: 150,
          avgStrideLengthCm: 64,
          ascentM: 0,
          descentM: 39.9,
        },
      ],
    });
    render(<ActivitySupplements detail={detail} />);

    expect(screen.getByRole("heading", { name: "公里分段" })).toBeInTheDocument();
    expect(screen.getByText("2 段")).toBeInTheDocument();
    const table = screen.getByRole("table");
    expect(within(table).getByText("1.00 km")).toBeInTheDocument();
    expect(within(table).getByText("211 m")).toBeInTheDocument();
    expect(within(table).getAllByText("10'00\"/km")).toHaveLength(1);
    expect(within(table).getByText("10'16\"/km")).toBeInTheDocument();
    expect(within(table).getByText("50 m / 10 m")).toBeInTheDocument();
    expect(within(table).getByText("0 m / 40 m")).toBeInTheDocument();
    expect(within(table).getByText("150 bpm")).toBeInTheDocument();
    expect(within(table).getByText("170 步/分")).toBeInTheDocument();
    expect(within(table).getByText("90 cm")).toBeInTheDocument();
  });

  it("renders recovery heart rates only when samples exist", () => {
    const good = makeDetail("recovery", {
      recoveryHeartRates: [
        { tMs: 1_700_000_000_000, bpm: 150 },
        { tMs: 1_700_000_001_000, bpm: 142 },
        { tMs: 1_700_000_002_000, bpm: 135 },
      ],
    });
    const { rerender } = render(<ActivitySupplements detail={good} />);

    expect(screen.getByRole("heading", { name: "运动后恢复心率" })).toBeInTheDocument();
    expect(screen.getByText(/3 个采样/)).toBeInTheDocument();
    expect(screen.getByText("150 bpm")).toBeInTheDocument();

    rerender(
      <ActivitySupplements
        detail={makeDetail("empty-recovery", { recoveryHeartRates: [] })}
      />,
    );
    expect(screen.queryByText("运动后恢复心率")).not.toBeInTheDocument();
  });

  it("renders slope segments as a separate summary", () => {
    const detail = makeDetail("slopes", {
      slopes: [
        {
          index: 1,
          distanceM: 1097.7,
          durationMs: 280_000,
          ascentM: 25.8,
          gradePct: 2,
          startDistanceM: 32_513.7,
        },
      ],
    });
    render(<ActivitySupplements detail={detail} />);

    expect(screen.getByRole("heading", { name: "坡段" })).toBeInTheDocument();
    const table = screen.getByRole("table");
    expect(within(table).getByText("1.10 km")).toBeInTheDocument();
    expect(within(table).getByText("4:40")).toBeInTheDocument();
    expect(within(table).getByText("2.0%")).toBeInTheDocument();
    expect(within(table).getByText("25.8 m")).toBeInTheDocument();
    expect(within(table).getByText("32.51 km")).toBeInTheDocument();
  });
});
