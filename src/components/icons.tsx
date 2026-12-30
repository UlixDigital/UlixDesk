import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function base(props: IconProps) {
  return {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    "aria-hidden": true as const,
    ...props,
  };
}

export function BuildingIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M4 20.25h16M6 20.25V5.75A1.25 1.25 0 0 1 7.25 4.5h6.5A1.25 1.25 0 0 1 15 5.75v14.5M15 20.25v-8.5A1.25 1.25 0 0 1 16.25 10.5H18.5A1.25 1.25 0 0 1 19.75 11.75v8.5M8.25 8.25h.01M8.25 11.25h.01M8.25 14.25h.01M11.25 8.25h.01M11.25 11.25h.01M11.25 14.25h.01"
      />
    </svg>
  );
}

export function PlusIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path strokeLinecap="round" d="M12 5.5v13M5.5 12h13" />
    </svg>
  );
}

export function OnboardingIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9.75 11.75a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5ZM3.75 19.25v-.5a3.25 3.25 0 0 1 3.25-3.25h5.5a3.25 3.25 0 0 1 3.25 3.25v.5M18.25 8v6M15.25 11h6"
      />
    </svg>
  );
}

export function FolderIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3.75 7.75A1.75 1.75 0 0 1 5.5 6h3.9c.4 0 .79.16 1.07.45l1.16 1.2c.28.29.67.45 1.07.45h5.8A1.75 1.75 0 0 1 20.25 9.85v7.4a1.75 1.75 0 0 1-1.75 1.75h-13A1.75 1.75 0 0 1 3.75 17.25v-9.5Z"
      />
    </svg>
  );
}

export function SearchIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="11" cy="11" r="6.25" />
      <path strokeLinecap="round" d="M16 16.5 20 20.5" />
    </svg>
  );
}

export function KeyIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="8.25" cy="15" r="3.25" />
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M11 13.25 19.25 5M16.25 8l2.25 2.25M14 10.25l2.25 2.25"
      />
    </svg>
  );
}

export function UsersIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M16 20.25v-1.5A2.75 2.75 0 0 0 13.25 16h-6.5A2.75 2.75 0 0 0 4 18.75v1.5M10 12.25a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5ZM20 20.25v-1.5A2.75 2.75 0 0 0 17.25 16M16.5 5.9a3.25 3.25 0 0 1 0 6.2"
      />
    </svg>
  );
}

export function ClockIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="8.25" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 7.75V12l2.75 2" />
    </svg>
  );
}

export function DocumentIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M7.5 3.75h6.2L18.25 8.3V20.25H7.5A1.75 1.75 0 0 1 5.75 18.5V5.5A1.75 1.75 0 0 1 7.5 3.75Z"
      />
      <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 3.9V8.4h4.5M8.75 12.25h6.5M8.75 15.75h6.5" />
    </svg>
  );
}

export function DashboardIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.25" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.25" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.25" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.25" />
    </svg>
  );
}

export function PlannerIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="3.75" y="5.25" width="5" height="13.5" rx="1.25" />
      <rect x="9.5" y="5.25" width="5" height="9.5" rx="1.25" />
      <rect x="15.25" y="5.25" width="5" height="11.25" rx="1.25" />
    </svg>
  );
}

export function ChartIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M4.75 19.25h14.5M7 16.5v-4.25M12 16.5V7.75M17 16.5v-7.5" />
    </svg>
  );
}

export function InboxIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M4.5 13.25 6.4 6.7A1.75 1.75 0 0 1 8.08 5.5h7.84a1.75 1.75 0 0 1 1.68 1.2l1.9 6.55"
      />
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M4.5 13.25h4.1l1.15 2.1h4.5l1.15-2.1h4.1v4.5A1.75 1.75 0 0 1 17.75 19.5H6.25A1.75 1.75 0 0 1 4.5 17.75v-4.5Z"
      />
    </svg>
  );
}

export function SwitchBoardsIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="3.75" y="5.25" width="10.5" height="8.25" rx="1.4" />
      <rect x="9.75" y="10.5" width="10.5" height="8.25" rx="1.4" />
    </svg>
  );
}

export function SunIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="3.75" />
      <path
        strokeLinecap="round"
        d="M12 3.5v1.75M12 18.75V20.5M4.75 12H3M21 12h-1.75M6.1 6.1l1.24 1.24M16.66 16.66l1.24 1.24M17.9 6.1l-1.24 1.24M7.34 16.66 6.1 17.9"
      />
    </svg>
  );
}

export function MoonIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M16.4 14.6A6.4 6.4 0 0 1 9.4 5.7 6.75 6.75 0 1 0 18.3 14a6.3 6.3 0 0 1-1.9.6Z"
      />
    </svg>
  );
}

export function DeskIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M5.25 6.75h13.5A1.5 1.5 0 0 1 20.25 8.25v8.25a1.5 1.5 0 0 1-1.5 1.5H9.3L5.25 21v-3H5.25a1.5 1.5 0 0 1-1.5-1.5V8.25a1.5 1.5 0 0 1 1.5-1.5Z"
      />
      <path strokeLinecap="round" d="M8.25 11.25h7.5M8.25 14.25h4.5" />
    </svg>
  );
}

export function MyDeskIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9 5.25H6.75a1.5 1.5 0 0 0-1.5 1.5v12a1.5 1.5 0 0 0 1.5 1.5h10.5a1.5 1.5 0 0 0 1.5-1.5v-12a1.5 1.5 0 0 0-1.5-1.5H15M9 5.25a1.5 1.5 0 0 1 1.5-1.5h3a1.5 1.5 0 0 1 1.5 1.5 1.5 1.5 0 0 1-1.5 1.5h-3A1.5 1.5 0 0 1 9 5.25Zm0 8.25 2.25 2.25L15 11.25"
      />
    </svg>
  );
}

export function PaperclipIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="m15.75 8.25-6.22 6.22a2.25 2.25 0 0 0 3.18 3.18l7.06-7.06a3.75 3.75 0 0 0-5.3-5.3L7.1 12.66a5.25 5.25 0 0 0 7.42 7.42l5.48-5.48"
      />
    </svg>
  );
}

export function HistoryIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M4.75 12a7.25 7.25 0 1 0 2.12-5.13M4.75 4.75v4.5h4.5"
      />
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 8.25V12l2.25 1.5" />
    </svg>
  );
}

export function TicketIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M4.5 6.75h15a.75.75 0 0 1 .75.75v2.25a2.25 2.25 0 0 0 0 4.5v2.25a.75.75 0 0 1-.75.75h-15a.75.75 0 0 1-.75-.75v-2.25a2.25 2.25 0 0 0 0-4.5V7.5a.75.75 0 0 1 .75-.75ZM14.25 7v2M14.25 11v2M14.25 15v2"
      />
    </svg>
  );
}

export function StopwatchIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="13.25" r="6.75" />
      <path strokeLinecap="round" d="M12 10v3.5M10 3.75h4M12 3.75v2.75M18 7.25l1.25-1.25" />
    </svg>
  );
}

export function CheckCircleIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="8.25" />
      <path strokeLinecap="round" strokeLinejoin="round" d="m8.5 12.25 2.4 2.4 4.6-4.9" />
    </svg>
  );
}

export function ReopenIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M19 9.25A7.5 7.5 0 0 0 5.6 8M5 14.75A7.5 7.5 0 0 0 18.4 16M19 4.75v4.5h-4.5M5 19.25v-4.5h4.5"
      />
    </svg>
  );
}

export function DownloadIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.75v10M8 11l4 4 4-4M5 19.25h14" />
    </svg>
  );
}

export function CalendarIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="4.25" y="5.5" width="15.5" height="14.25" rx="1.75" />
      <path strokeLinecap="round" d="M4.25 10h15.5M8.5 3.75v3.5M15.5 3.75v3.5" />
    </svg>
  );
}
