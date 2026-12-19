import React from 'react';

function Svg({ size = 20, className = '', children }) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={className}
            aria-hidden="true"
        >
            {children}
        </svg>
    );
}

export function IconSpark({ size, className }) {
    return (
        <Svg size={size} className={className}>
            <path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z" />
            <path d="M19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16z" />
        </Svg>
    );
}

export function IconDocument({ size, className }) {
    return (
        <Svg size={size} className={className}>
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="16" y1="13" x2="8" y2="13" />
            <line x1="16" y1="17" x2="8" y2="17" />
        </Svg>
    );
}

export function IconBriefcase({ size, className }) {
    return (
        <Svg size={size} className={className}>
            <rect x="2" y="7" width="20" height="14" rx="2" />
            <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
        </Svg>
    );
}

export function IconCheck({ size, className }) {
    return (
        <Svg size={size} className={className}>
            <polyline points="20 6 9 17 4 12" />
        </Svg>
    );
}

export function IconClock({ size, className }) {
    return (
        <Svg size={size} className={className}>
            <circle cx="12" cy="12" r="10" />
            <polyline points="12 6 12 12 16 14" />
        </Svg>
    );
}

export function IconWarning({ size, className }) {
    return (
        <Svg size={size} className={className}>
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
            <line x1="12" y1="9" x2="12" y2="13" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
        </Svg>
    );
}

export function IconX({ size, className }) {
    return (
        <Svg size={size} className={className}>
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
        </Svg>
    );
}

export function IconArrowRight({ size, className }) {
    return (
        <Svg size={size} className={className}>
            <line x1="5" y1="12" x2="19" y2="12" />
            <polyline points="12 5 19 12 12 19" />
        </Svg>
    );
}

export function IconArrowLeft({ size, className }) {
    return (
        <Svg size={size} className={className}>
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
        </Svg>
    );
}

export function IconSearch({ size, className }) {
    return (
        <Svg size={size} className={className}>
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </Svg>
    );
}

export function IconDownload({ size, className }) {
    return (
        <Svg size={size} className={className}>
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
        </Svg>
    );
}

export function IconTrash({ size, className }) {
    return (
        <Svg size={size} className={className}>
            <polyline points="3 6 5 6 21 6" />
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
        </Svg>
    );
}

export function IconPlay({ size, className }) {
    return (
        <Svg size={size} className={className}>
            <polygon points="5 3 19 12 5 21 5 3" />
        </Svg>
    );
}

export function IconRefresh({ size, className }) {
    return (
        <Svg size={size} className={className}>
            <polyline points="23 4 23 10 17 10" />
            <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
        </Svg>
    );
}

export function IconUser({ size, className }) {
    return (
        <Svg size={size} className={className}>
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
            <circle cx="12" cy="7" r="4" />
        </Svg>
    );
}

export function IconChart({ size, className }) {
    return (
        <Svg size={size} className={className}>
            <line x1="18" y1="20" x2="18" y2="10" />
            <line x1="12" y1="20" x2="12" y2="4" />
            <line x1="6" y1="20" x2="6" y2="14" />
        </Svg>
    );
}

export function IconSend({ size, className }) {
    return (
        <Svg size={size} className={className}>
            <line x1="22" y1="2" x2="11" y2="13" />
            <polygon points="22 2 15 22 11 13 2 9 22 2" />
        </Svg>
    );
}

export function IconExternalLink({ size, className }) {
    return (
        <Svg size={size} className={className}>
            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
            <polyline points="15 3 21 3 21 9" />
            <line x1="10" y1="14" x2="21" y2="3" />
        </Svg>
    );
}

export function IconCopy({ size, className }) {
    return (
        <Svg size={size} className={className}>
            <rect x="9" y="9" width="13" height="13" rx="2" />
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </Svg>
    );
}

export function IconUpload({ size, className }) {
    return (
        <Svg size={size} className={className}>
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
        </Svg>
    );
}
