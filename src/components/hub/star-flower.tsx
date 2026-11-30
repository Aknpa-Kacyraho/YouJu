interface StarFlowerProps {
  size?: number;
  className?: string;
}

export function StarFlower({ size = 12, className }: StarFlowerProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M12 1.5c.9 6 2.1 7.2 8.1 8.1-6 .9-7.2 2.1-8.1 8.1-.9-6-2.1-7.2-8.1-8.1 6-.9 7.2-2.1 8.1-8.1Z"
        fill="currentColor"
      />
    </svg>
  );
}
