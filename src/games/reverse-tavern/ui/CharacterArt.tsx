import type { CharacterId } from "../rules/characters";

const PALETTES: Record<
  CharacterId,
  {
    name: string;
    hair: string;
    hairDark: string;
    eye: string;
    coat: string;
    coatDark: string;
    shirt: string;
    accent: string;
    bg1: string;
    bg2: string;
    style: "bob" | "side" | "long" | "neat";
  }
> = {
  rin: {
    name: "久世凛",
    hair: "#9a5b3a",
    hairDark: "#5f3524",
    eye: "#d9a441",
    coat: "#3f2e25",
    coatDark: "#241a15",
    shirt: "#d9c3a6",
    accent: "#d69a6a",
    bg1: "#2c1d17",
    bg2: "#0b0908",
    style: "side",
  },
  sumi: {
    name: "雨宫澄",
    hair: "#2f6f6a",
    hairDark: "#1b4643",
    eye: "#a8cfc0",
    coat: "#1c2b37",
    coatDark: "#101a22",
    shirt: "#cad9d8",
    accent: "#7fc7bd",
    bg1: "#14262b",
    bg2: "#070d10",
    style: "bob",
  },
  chikage: {
    name: "白石千景",
    hair: "#8d7aa8",
    hairDark: "#584a70",
    eye: "#b58bd9",
    coat: "#382a3e",
    coatDark: "#201725",
    shirt: "#e4d8e9",
    accent: "#b7a0d9",
    bg1: "#261c2e",
    bg2: "#0b080f",
    style: "long",
  },
  ritsu: {
    name: "早乙女律",
    hair: "#3b2f2a",
    hairDark: "#221a17",
    eye: "#6f9bc4",
    coat: "#26323f",
    coatDark: "#141c24",
    shirt: "#dbe4ec",
    accent: "#8fb4d9",
    bg1: "#17222e",
    bg2: "#070b0f",
    style: "neat",
  },
};

function Hair({
  style,
  hair,
  hairDark,
}: {
  style: "bob" | "side" | "long" | "neat";
  hair: string;
  hairDark: string;
}) {
  if (style === "long") {
    return (
      <>
        <path
          d="M182 312 C170 220 218 158 300 158 C382 158 430 220 418 312 C430 410 448 520 436 680 C420 760 380 800 344 812 C362 700 356 560 340 470 L260 470 C244 560 238 700 256 812 C220 800 180 760 164 680 C152 520 170 410 182 312 Z"
          fill={hairDark}
        />
        <path
          d="M196 320 C184 236 226 182 300 182 C374 182 416 236 404 320 C396 388 404 440 380 500 C372 430 360 386 342 360 C312 392 288 396 258 360 C240 386 228 430 220 500 C196 440 204 388 196 320 Z"
          fill={hair}
        />
        <path d="M204 300 C230 260 268 246 300 246 C332 246 370 260 396 300 C366 286 332 280 300 280 C268 280 234 286 204 300 Z" fill={hairDark} opacity="0.45" />
      </>
    );
  }
  if (style === "side") {
    return (
      <>
        <path
          d="M190 320 C178 228 224 170 300 170 C380 170 424 228 410 320 C420 388 410 452 392 486 C380 426 360 386 342 360 C312 394 286 398 254 362 C238 390 222 430 210 486 C192 452 180 388 190 320 Z"
          fill={hairDark}
        />
        <path
          d="M202 330 C192 246 232 194 300 194 C368 194 408 246 398 330 C392 382 380 424 360 454 C350 398 332 366 310 350 C286 378 260 384 232 356 C218 386 206 418 202 454 C196 410 198 370 202 330 Z"
          fill={hair}
        />
        <path d="M204 318 C246 276 302 258 356 270 C330 282 302 304 280 334 C256 318 230 316 204 318 Z" fill={hairDark} opacity="0.42" />
      </>
    );
  }
  if (style === "neat") {
    return (
      <>
        <path
          d="M194 318 C184 232 228 176 300 176 C372 176 416 232 406 318 C412 362 404 406 392 438 C382 390 366 358 348 338 L252 338 C234 358 218 390 208 438 C196 406 188 362 194 318 Z"
          fill={hairDark}
        />
        <path
          d="M204 324 C196 248 236 198 300 198 C364 198 404 248 396 324 C390 360 380 392 366 418 C358 374 344 346 326 326 L274 326 C256 346 242 374 234 418 C220 392 210 360 204 324 Z"
          fill={hair}
        />
        <path d="M222 300 C258 270 342 270 378 300 C350 288 322 282 300 282 C278 282 250 288 222 300 Z" fill={hairDark} opacity="0.35" />
      </>
    );
  }
  return (
    <>
      <path
        d="M192 318 C182 232 226 172 300 172 C374 172 418 232 408 318 C414 374 404 430 388 470 C378 414 360 376 340 350 C312 390 288 394 260 350 C240 376 222 414 212 470 C196 430 186 374 192 318 Z"
        fill={hairDark}
      />
      <path
        d="M202 326 C194 250 234 198 300 198 C366 198 406 250 398 326 C392 372 380 412 364 444 C352 396 334 366 312 348 C290 384 264 390 238 354 C222 380 210 410 204 444 C198 404 198 360 202 326 Z"
        fill={hair}
      />
      <path d="M218 306 C254 272 346 272 382 306 C350 292 326 286 300 286 C274 286 250 292 218 306 Z" fill={hairDark} opacity="0.4" />
    </>
  );
}

function Bangs({
  style,
  hair,
  hairDark,
}: {
  style: "bob" | "side" | "long" | "neat";
  hair: string;
  hairDark: string;
}) {
  if (style === "long") {
    return (
      <g>
        <path
          d="M204 300 C220 240 262 214 300 214 C338 214 380 240 396 300 C372 284 348 278 322 292 C308 318 306 342 300 360 C294 342 292 318 278 292 C252 278 228 284 204 300 Z"
          fill={hair}
        />
        <path d="M248 246 C270 236 330 236 352 246" stroke={hairDark} strokeWidth="3" fill="none" opacity="0.45" />
        <path d="M214 292 C238 266 260 252 284 246" stroke={hairDark} strokeWidth="2" fill="none" opacity="0.35" />
      </g>
    );
  }
  if (style === "side") {
    return (
      <g>
        <path
          d="M206 300 C236 244 280 220 330 224 C360 226 384 244 396 286 C366 270 344 268 322 282 C304 302 292 330 286 356 C276 330 258 306 238 296 C226 290 216 294 206 300 Z"
          fill={hair}
        />
        <path d="M236 262 C270 242 316 236 350 250" stroke={hairDark} strokeWidth="3" fill="none" opacity="0.4" />
      </g>
    );
  }
  if (style === "neat") {
    return (
      <g>
        <path
          d="M208 292 C238 242 276 222 316 226 C356 230 384 248 396 288 C374 276 352 272 332 278 C316 296 308 320 300 342 C292 320 284 296 268 278 C248 272 226 276 208 292 Z"
          fill={hair}
        />
        <path d="M240 254 C274 238 330 238 362 254" stroke={hairDark} strokeWidth="3" fill="none" opacity="0.35" />
      </g>
    );
  }
  return (
    <g>
      <path
        d="M206 298 C232 246 270 222 310 224 C352 226 384 246 396 288 C372 274 350 270 330 278 C314 296 306 320 300 342 C294 320 286 296 270 278 C250 270 226 276 206 298 Z"
        fill={hair}
      />
      <path d="M234 258 C268 240 332 240 366 258" stroke={hairDark} strokeWidth="3" fill="none" opacity="0.35" />
    </g>
  );
}

export function CharacterArt({
  id,
  className,
}: {
  id: CharacterId;
  className?: string;
}) {
  const p = PALETTES[id];
  const gid = `reverse-art-${id}`;

  return (
    <svg
      viewBox="0 0 600 900"
      className={className}
      role="img"
      aria-label={`${p.name} 立绘`}
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient id={`${gid}-bg`} x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor={p.bg1} />
          <stop offset="1" stopColor={p.bg2} />
        </linearGradient>
        <radialGradient id={`${gid}-glow`} cx="0.5" cy="0.3" r="0.55">
          <stop offset="0" stopColor={p.accent} stopOpacity="0.28" />
          <stop offset="1" stopColor={p.accent} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${gid}-hair`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={p.hair} />
          <stop offset="1" stopColor={p.hairDark} />
        </linearGradient>
        <linearGradient id={`${gid}-coat`} x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor={p.coat} />
          <stop offset="1" stopColor={p.coatDark} />
        </linearGradient>
        <linearGradient id={`${gid}-eye`} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor={p.eye} />
          <stop offset="1" stopColor={p.hairDark} />
        </linearGradient>
        <filter id={`${gid}-soft`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>

      <rect width="600" height="900" fill={`url(#${gid}-bg)`} />
      <rect width="600" height="900" fill={`url(#${gid}-glow)`} />

      {/* window frames */}
      <g opacity="0.22" stroke={p.accent} strokeWidth="3" fill="none">
        <rect x="42" y="70" width="516" height="420" rx="6" />
        <path d="M300 70 V490 M42 300 H558" />
        <path d="M72 96 L208 214 M392 262 L520 376" opacity="0.5" />
      </g>

      {/* body */}
      <path
        d="M100 900 C106 728 160 632 248 604 L352 604 C440 632 494 728 500 900 Z"
        fill={`url(#${gid}-coat)`}
      />
      <path
        d="M248 604 C270 660 330 660 352 604 L372 640 C340 700 260 700 228 640 Z"
        fill={p.shirt}
        opacity="0.92"
      />
      <path
        d="M300 640 L342 900 H258 Z"
        fill={p.coatDark}
        opacity="0.45"
      />

      {/* neck */}
      <path d="M266 500 C272 548 328 548 334 500 L334 612 C314 626 286 626 266 612 Z" fill="#e8c3af" />
      <path d="M266 560 C286 586 314 586 334 560 L334 612 C314 626 286 626 266 612 Z" fill="#d8ad98" opacity="0.6" />

      {/* ears */}
      <ellipse cx="190" cy="372" rx="22" ry="36" fill="#e8c3af" />
      <ellipse cx="410" cy="372" rx="22" ry="36" fill="#e8c3af" />

      {/* hair back */}
      <Hair style={p.style} hair={`url(#${gid}-hair)`} hairDark={p.hairDark} />

      {/* face */}
      <path
        d="M196 330 C196 244 238 202 300 202 C362 202 404 244 404 330 C404 414 366 486 300 508 C234 486 196 414 196 330 Z"
        fill="#f2d3c1"
      />
      <path
        d="M300 508 C266 496 236 466 220 428 C246 468 274 486 300 492 C326 486 354 468 380 428 C364 466 334 496 300 508 Z"
        fill="#e2b8a5"
        opacity="0.6"
      />

      {/* bangs */}
      <Bangs style={p.style} hair={`url(#${gid}-hair)`} hairDark={p.hairDark} />

      {/* brows */}
      <path d="M222 326 Q246 310 272 322" stroke={p.hairDark} strokeWidth="7" fill="none" strokeLinecap="round" />
      <path d="M328 322 Q354 310 378 326" stroke={p.hairDark} strokeWidth="7" fill="none" strokeLinecap="round" />

      {/* eyes */}
      <g>
        <path d="M216 364 Q244 336 274 364 Q244 392 216 364 Z" fill="#f7f2ec" />
        <path d="M326 364 Q356 336 384 364 Q356 392 326 364 Z" fill="#f7f2ec" />
        <circle cx="246" cy="364" r="17" fill={`url(#${gid}-eye)`} />
        <circle cx="354" cy="364" r="17" fill={`url(#${gid}-eye)`} />
        <circle cx="246" cy="364" r="8" fill="#15100d" />
        <circle cx="354" cy="364" r="8" fill="#15100d" />
        <circle cx="251" cy="358" r="5" fill="white" opacity="0.9" />
        <circle cx="359" cy="358" r="5" fill="white" opacity="0.9" />
        <path d="M216 364 Q244 336 274 364" stroke="#3a2620" strokeWidth="4" fill="none" strokeLinecap="round" />
        <path d="M326 364 Q356 336 384 364" stroke="#3a2620" strokeWidth="4" fill="none" strokeLinecap="round" />
      </g>

      {/* nose */}
      <path d="M298 408 Q304 416 298 422" stroke="#cf9f8b" strokeWidth="3" fill="none" strokeLinecap="round" />
      {/* mouth */}
      <path d="M282 448 Q300 458 318 448" stroke="#a85f62" strokeWidth="4" fill="none" strokeLinecap="round" />
      {/* blush */}
      <ellipse cx="224" cy="414" rx="26" ry="10" fill={p.accent} opacity="0.18" />
      <ellipse cx="376" cy="414" rx="26" ry="10" fill={p.accent} opacity="0.18" />

      {/* collar / lapels */}
      <path d="M248 604 L300 660 L352 604 L382 628 L340 900 H260 L218 628 Z" fill="none" stroke={p.accent} strokeOpacity="0.45" strokeWidth="3" />
      <path d="M248 604 L300 660 L352 604" stroke={p.shirt} strokeWidth="5" fill="none" opacity="0.8" />

      {/* character accessory */}
      {id === "rin" ? (
        <g>
          <circle cx="392" cy="680" r="34" fill={p.coatDark} stroke={p.accent} strokeWidth="3" />
          <circle cx="392" cy="680" r="24" fill="none" stroke={p.accent} strokeWidth="2" opacity="0.8" />
          <path d="M392 658 L398 674 L416 680 L398 686 L392 704 L386 686 L368 680 L386 674 Z" fill={p.accent} />
          <rect x="138" y="690" width="74" height="38" rx="4" fill={p.shirt} opacity="0.85" transform="rotate(-8 138 690)" />
          <path d="M148 700 H200 M148 710 H188" stroke={p.coatDark} strokeWidth="2" opacity="0.5" />
        </g>
      ) : null}
      {id === "sumi" ? (
        <g>
          <path d="M138 650 L236 626 L250 760 L152 784 Z" fill={p.shirt} opacity="0.92" />
          <path d="M156 660 L228 642 M160 690 L234 674 M164 720 L238 704 M168 750 L242 734" stroke={p.accent} strokeWidth="2" opacity="0.7" />
          <path d="M138 650 L236 626 L250 760 L152 784 Z" fill="none" stroke={p.accent} strokeWidth="2" opacity="0.6" />
        </g>
      ) : null}
      {id === "chikage" ? (
        <g>
          <rect x="368" y="650" width="104" height="142" rx="5" fill={p.coatDark} stroke={p.accent} strokeWidth="2" />
          <rect x="380" y="664" width="80" height="112" rx="2" fill={p.shirt} opacity="0.9" />
          <path d="M392 684 H448 M392 700 H440 M392 716 H448 M392 732 H430" stroke={p.hairDark} strokeWidth="2" opacity="0.45" />
          <path d="M462 650 V716 L452 704 L442 716 V650 Z" fill={p.accent} opacity="0.85" />
        </g>
      ) : null}
      {id === "ritsu" ? (
        <g>
          <rect x="132" y="668" width="94" height="124" rx="4" fill={p.accent} opacity="0.75" />
          <path d="M150 690 H208 M150 708 H198 M150 726 H208" stroke={p.coatDark} strokeWidth="2" opacity="0.55" />
          <circle cx="404" cy="744" r="22" fill={p.coatDark} stroke={p.accent} strokeWidth="3" />
          <path d="M404 728 V746 L416 752" stroke={p.shirt} strokeWidth="3" fill="none" strokeLinecap="round" />
          <path d="M370 640 L410 640 L410 700 L370 700 Z" fill={p.shirt} opacity="0.9" />
          <path d="M356 640 H424" stroke={p.accent} strokeWidth="4" />
        </g>
      ) : null}

      {/* soft vignette */}
      <rect width="600" height="900" fill="transparent" />
      <ellipse cx="300" cy="370" rx="210" ry="240" fill={p.accent} opacity="0.04" filter={`url(#${gid}-soft)`} />
    </svg>
  );
}
