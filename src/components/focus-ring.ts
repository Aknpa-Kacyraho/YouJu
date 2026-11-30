/**
 * 游局统一键盘焦点环。
 * 2px outline + 3px offset + 品牌金；鼠标点击不会触发（:focus-visible）。
 * 组件不要再用 outline-none 覆盖它。
 */
export const FOCUS_RING =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-brand";
