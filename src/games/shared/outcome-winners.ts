/**
 * 正常结算时游戏 state 会写入 winner；认输/取消等平台结束路径只写
 * Game.outcome，不会回写 state。UI 必须先信投影，再用 outcome 兜底。
 */
export function resolveWinnerSeats(
  viewWinners: readonly number[],
  outcomeWinners: readonly number[] | undefined,
): number[] {
  return viewWinners.length > 0
    ? [...viewWinners]
    : [...(outcomeWinners ?? [])];
}

export function resolveWinnerSeat(
  viewWinner: number | null,
  outcomeWinners: readonly number[] | undefined,
): number | null {
  if (viewWinner !== null) return viewWinner;
  const winners = outcomeWinners ?? [];
  return winners.length === 1 ? winners[0]! : null;
}
