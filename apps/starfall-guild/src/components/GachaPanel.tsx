import {
  CHARACTER_BY_ID,
  GACHA,
  bannerIsEnded,
  type BannerDef,
} from "../game/content";
import { bannerCurrency, bannerPity } from "../game/economy";
import type { SaveState } from "../game/types";

export function GachaPanel({
  save,
  banner,
  busy,
  now,
  onPull,
  onOpenReview,
}: {
  save: SaveState;
  banner: BannerDef;
  busy: boolean;
  now: number;
  onPull: (count: 1 | 10) => void;
  onOpenReview: () => void;
}) {
  const pity = bannerPity(save, banner.id);
  const wallet = bannerCurrency(save, banner);
  const ended = bannerIsEnded(banner, now);
  const remainingDays = banner.endsAt
    ? Math.max(
        0,
        Math.ceil((Date.parse(banner.endsAt) - now) / (24 * 60 * 60 * 1000)),
      )
    : null;
  const single = !ended && wallet >= banner.costSingle;
  const ten = !ended && wallet >= banner.costTen;
  const untilHard = Math.max(0, GACHA.ssrHardPity - pity.ssrPity);
  const untilUR = Math.max(0, GACHA.urHardPity - pity.urPity);
  const up = banner.up?.ssrId
    ? CHARACTER_BY_ID.get(banner.up.ssrId) ?? null
    : null;
  const upCurrency = banner.currency === "starlight" ? "星缘契约" : "招募契约";
  const bannerCharacter =
    CHARACTER_BY_ID.get(banner.id === "starlight" ? "evelyn" : "hoshiori") ??
    null;

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-2xl border border-gold/20 bg-ink/40">
        <div className="relative h-52 sm:h-64">
          <img
            src={bannerCharacter?.art.card}
            alt=""
            className="absolute inset-0 h-full w-full object-cover object-[50%_36%] opacity-85"
            onError={(event) => {
              event.currentTarget.style.display = "none";
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-r from-ink via-ink/80 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-ink/80 via-ink/5 to-transparent" />
          <div className="relative z-10 flex h-full flex-col justify-end p-4 sm:p-5">
            <p className="text-[10px] tracking-[0.3em] text-gold/60">
              {banner.subtitle}
            </p>
            <h2 className="mt-1 font-display text-2xl text-parchment sm:text-3xl">
              {banner.name}
            </h2>
            <p className="mt-1 max-w-md text-[11px] leading-5 text-parchment/60">
              {ended
                ? "本期星海邂逅已结束。已获得的星缘契约会保留，下一次活动仍可使用。"
                : banner.description}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-gold/25 bg-ink/60 px-2.5 py-1 text-[10px] text-gold">
                持有 {wallet} {upCurrency}
              </span>
              {up && (
                <span className="rounded-full border border-fuchsia-300/30 bg-fuchsia-300/10 px-2.5 py-1 text-[10px] text-fuchsia-100">
                  本期 UP · {up.name}（{up.rarity}）
                </span>
              )}
              {(banner.period || banner.endsAt) && (
                <span className="rounded-full border border-gold/20 bg-ink/60 px-2.5 py-1 text-[10px] text-parchment/55">
                  {ended
                    ? "本期已结束"
                    : remainingDays !== null
                      ? `剩 ${remainingDays} 天`
                      : banner.period}
                </span>
              )}
            </div>
          </div>
        </div>

        {banner.id === "standard" && !save.firstTenDone && (
          <p className="border-t border-gold/15 bg-gold/10 px-4 py-2.5 text-[11px] text-gold/90">
            新手首次十连必出 SSR（仅常驻池一次）
          </p>
        )}
      </div>

      {ended ? (
        <div className="rounded-2xl border border-white/10 bg-ink/45 px-4 py-5 text-center text-[11px] leading-6 text-parchment/45">
          <p>
            本期星海邂逅已结束。已获得的星缘契约不会清零，下一次限定活动仍可使用。
          </p>
          <button
            type="button"
            onClick={onOpenReview}
            className="mt-3 min-h-9 rounded-lg border border-gold/25 bg-gold/5 px-3 text-[10px] text-gold/80"
          >
            查看公会回顾 →
          </button>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            disabled={!single || busy}
            onClick={() => onPull(1)}
            className="gold-frame flex min-h-[104px] flex-col items-center justify-center rounded-2xl bg-panel/60 px-4 text-center transition enabled:hover:border-gold/50 disabled:opacity-35"
          >
            <span className="font-display text-lg text-gold">单抽</span>
            <span className="mt-1 text-xs text-parchment/50">
              {banner.costSingle} {upCurrency}
            </span>
          </button>
          <button
            type="button"
            disabled={!ten || busy}
            onClick={() => onPull(10)}
            className="gold-frame flex min-h-[124px] flex-col items-center justify-center rounded-2xl border-gold/40 bg-gradient-to-br from-gold/25 via-gold/15 to-fuchsia-300/10 px-4 text-center transition enabled:hover:border-gold/60 disabled:opacity-35"
          >
            <span className="font-display text-2xl text-gold">十连招募</span>
            <span className="mt-1 text-xs text-parchment/55">
              {banner.costTen} {upCurrency} · 至少 1 名 SR
            </span>
            <span className="mt-1 text-[10px] text-gold/60">
              保底进度累计 10 次
            </span>
          </button>
        </div>
      )}

      <div className="rounded-2xl border border-gold/15 bg-ink/40 p-4">
        <div className="grid gap-2 text-[11px] text-parchment/65 sm:grid-cols-2">
          <div className="flex items-center justify-between rounded-xl bg-ink/60 px-3 py-2">
            <span>距离 SSR 保底</span>
            <span className="text-gold">{untilHard} 抽</span>
          </div>
          <div className="flex items-center justify-between rounded-xl bg-ink/60 px-3 py-2">
            <span>距离 UR 保底</span>
            <span className="text-fuchsia-200">{untilUR} 抽</span>
          </div>
          <div className="flex items-center justify-between rounded-xl bg-ink/60 px-3 py-2 sm:col-span-2">
            <span>保底规则</span>
            <span className="text-gold">
              60 抽内必得 SSR 或更高；120 抽内必得 UR
            </span>
          </div>
          <p className="px-1 text-[10px] leading-5 text-parchment/45 sm:col-span-2">
            限定池的保底 SSR/UR 必为当期 UP；非保底获得的 SSR/UR 可能不是当期 UP。十连至少一名 SR，保底与常驻池独立。
            重复角色自动转为角色信物。
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-gold/12 bg-ink/40 px-4 py-3 text-[11px] leading-5 text-parchment/40">
        {banner.currency === "starlight"
          ? "星缘契约来源：版本活动、周常、远征（1.1）。限定池不消耗招募契约，金币与抽卡货币完全分离。"
          : "招募契约来源：新手 100、每日首次登录 3、每日委托与图鉴奖励。金币与契约分离，抽卡不会拖垮设施升级。"}
      </div>
    </div>
  );
}
