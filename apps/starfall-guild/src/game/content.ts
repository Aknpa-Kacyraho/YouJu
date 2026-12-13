// 规则与内容数据统一放在 apps/starfall-game-core，前端这里只做 re-export。
// 服务端与前端必须引用同一份规则，禁止在本文件重新实现。
export * from "../../../starfall-game-core/src/content";
