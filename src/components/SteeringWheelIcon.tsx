interface SteeringWheelIconProps {
  className?: string;
}

export function SteeringWheelIcon({ className = 'h-4 w-4' }: SteeringWheelIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="2.2" />
      <path d="M3.4 10.5c2.6-.7 5.5-.9 8.6-.9s6 .2 8.6.9" />
      <path d="M9.8 12.6L4.2 15.8" />
      <path d="M14.2 12.6L19.8 15.8" />
      <path d="M12 14.2V21" />
    </svg>
  );
}
