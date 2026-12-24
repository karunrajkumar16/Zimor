'use client';

import React, { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Package,
  ShoppingBag,
  Users,
  CreditCard,
  Image as ImageIcon,
  ImagePlus,
  Megaphone,
  Boxes,
  Star,
  LogOut,
  Sun,
  Moon,
  Menu,
  X,
  ExternalLink,
  ChevronRight,
  Bell,
  CheckCircle2,
  AlertTriangle,
  Search,
  Truck,
  RotateCcw,
  Check,
  CheckCheck,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { playNotificationChime } from '@/lib/notificationSound';
import { AdminThemeProvider, useAdminTheme } from '@/context/AdminThemeContext';

interface NavItem {
  label: string;
  href: string;
  icon: React.ElementType;
  badge?: string;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

const NAV_SECTIONS: NavSection[] = [
  {
    title: 'MENU',
    items: [
      { label: 'Dashboard', href: '/admin', icon: LayoutDashboard },
    ],
  },
  {
    title: 'STORE OPERATIONS',
    items: [
      { label: 'Products', href: '/admin/products', icon: Package },
      { label: 'Orders Pipeline', href: '/admin/orders', icon: ShoppingBag },
      { label: 'Inventory Units', href: '/admin/inventory', icon: Boxes },
      { label: 'Transactions', href: '/admin/payments', icon: CreditCard },
    ],
  },
  {
    title: 'USER RELATIONSHIPS',
    items: [
      { label: 'Users Directory', href: '/admin/customers', icon: Users },
      { label: 'Customer Reviews', href: '/admin/reviews', icon: Star },
    ],
  },
  {
    title: 'STOREFRONT CMS',
    items: [
      { label: 'Hero Banners', href: '/admin/banners', icon: ImageIcon },
      { label: 'Visual Media Manager', href: '/admin/visual-media', icon: ImagePlus },
      { label: 'Announcement Bar', href: '/admin/announcements', icon: Megaphone },
    ],
  },
];

function AdminLayoutInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { toggleTheme, isDark } = useAdminTheme();
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [adminUser, setAdminUser] = useState<{ email: string; name: string; role?: string } | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [isExpandedMobile, setIsExpandedMobile] = useState(false);
  const hoverTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<Array<{
    _id: string;
    type: string;
    title: string;
    message: string;
    entityId?: string;
    entityType?: string;
    metadata?: Record<string, any>;
    read: boolean;
    readAt?: string;
    createdAt: string;
    isDemo?: boolean;
  }>>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  // Polling, deduplication, and sound refs
  const pollTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isPollingRef = useRef<boolean>(false);
  const hasInitialLoadedRef = useRef<boolean>(false);
  const knownNotificationIdsRef = useRef<Set<string>>(new Set());
  const pendingReadIdsRef = useRef<Set<string>>(new Set());
  const lastAuthVerifiedAtRef = useRef<number>(0);

  // Detect touch-only devices to switch from hover to tap-based expansion
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const checkTouch = () => {
        const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
        const hoverNone = window.matchMedia('(hover: none)').matches;
        setIsTouchDevice(hasTouch && hoverNone);
      };
      checkTouch();
      window.addEventListener('resize', checkTouch);
      return () => window.removeEventListener('resize', checkTouch);
    }
  }, []);


  // Anti-flicker hover handlers with 160ms debounce buffer
  const handleMouseEnter = () => {
    if (isTouchDevice) return;
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
      hoverTimeoutRef.current = null;
    }
    setIsHovered(true);
  };

  const handleMouseLeave = () => {
    if (isTouchDevice) return;
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
    }
    hoverTimeoutRef.current = setTimeout(() => {
      setIsHovered(false);
    }, 160);
  };

  useEffect(() => {
    return () => {
      if (hoverTimeoutRef.current) {
        clearTimeout(hoverTimeoutRef.current);
      }
    };
  }, []);

  const isExpanded = isTouchDevice ? isExpandedMobile : isHovered;

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setNotificationsOpen(false);
      }
    }
    if (notificationsOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [notificationsOpen]);

  // Visibility-Aware Admin Notification Polling (Serverless-Optimized)
  // Polls lightweight /unread-count every 60s strictly while visible & authenticated;
  // stops background timers completely when tab is hidden, and fetches full list only on
  // initial mount, unread-count increase, or visibility return.
  useEffect(() => {
    if (!isAuthenticated) return;

    const ACTIVE_POLL_INTERVAL = 60000;
    const FOCUS_DEBOUNCE_MS = 5000;
    let isMounted = true;
    let lastKnownServerUnread: number | null = null;

    const fetchFullNotifications = async () => {
      if (isPollingRef.current) return;
      isPollingRef.current = true;

      try {
        const res = await apiFetch('/api/admin/notifications?limit=25');
        if (!res.ok || !isMounted) return;

        const data = await res.json().catch(() => ({}));
        if (!isMounted || !data.success || !Array.isArray(data.notifications)) return;

        const incoming = data.notifications.map((n: any) => ({
          ...n,
          _id: n._id || n.id,
          id: n.id || n._id,
        }));

        if (hasInitialLoadedRef.current) {
          const hasNewUnread = incoming.some(
            (n: any) =>
              !n.read &&
              !knownNotificationIdsRef.current.has(n._id) &&
              !pendingReadIdsRef.current.has(n._id)
          );
          if (hasNewUnread) {
            playNotificationChime();
          }
        }

        incoming.forEach((n: any) => {
          knownNotificationIdsRef.current.add(n._id);
          if (n.read) {
            pendingReadIdsRef.current.delete(n._id);
          }
        });

        setNotifications(() => {
          return incoming.map((n: any) => {
            if (pendingReadIdsRef.current.has(n._id)) {
              return { ...n, read: true };
            }
            return n;
          });
        });

        const rawUnread = typeof data.unreadCount === 'number' ? data.unreadCount : 0;
        lastKnownServerUnread = rawUnread;
        const nextUnread = Math.max(0, rawUnread - pendingReadIdsRef.current.size);
        setUnreadCount((prev) => (prev === nextUnread ? prev : nextUnread));

        hasInitialLoadedRef.current = true;
      } catch {
        // Quiet fallback on network drops; retain current state without loss
      } finally {
        isPollingRef.current = false;
      }
    };

    const pollUnreadCountOrSync = async () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState !== 'visible'
      ) {
        return;
      }
      if (!hasInitialLoadedRef.current) {
        await fetchFullNotifications();
        return;
      }
      if (isPollingRef.current) return;
      isPollingRef.current = true;

      try {
        const res = await apiFetch('/api/admin/notifications/unread-count');
        if (!res.ok || !isMounted) return;
        const data = await res.json().catch(() => ({}));
        if (!isMounted || typeof data.unreadCount !== 'number') return;

        const serverUnread = data.unreadCount;
        const prevServerUnread = lastKnownServerUnread ?? 0;
        lastKnownServerUnread = serverUnread;
        const effectiveUnread = Math.max(0, serverUnread - pendingReadIdsRef.current.size);

        setUnreadCount((prev) => (prev === effectiveUnread ? prev : effectiveUnread));

        if (serverUnread > prevServerUnread) {
          isPollingRef.current = false;
          await fetchFullNotifications();
        }
      } catch {
        // Retain current state on transient network failure
      } finally {
        isPollingRef.current = false;
      }
    };

    const scheduleNextPoll = () => {
      if (pollTimerRef.current) {
        clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      if (!isMounted) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      pollTimerRef.current = setTimeout(async () => {
        await pollUnreadCountOrSync();
        scheduleNextPoll();
      }, ACTIVE_POLL_INTERVAL);
    };

    // Initial full load on mount, then schedule visibility-gated 60s unread-count checks
    fetchFullNotifications().then(() => {
      scheduleNextPoll();
    });

    let lastFocusRefreshAt = Date.now();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        const now = Date.now();
        if (now - lastFocusRefreshAt > FOCUS_DEBOUNCE_MS) {
          lastFocusRefreshAt = now;
          pollUnreadCountOrSync();
        }
        scheduleNextPoll();
      } else if (pollTimerRef.current) {
        clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };

    const handleWindowFocus = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      const now = Date.now();
      if (now - lastFocusRefreshAt > FOCUS_DEBOUNCE_MS) {
        lastFocusRefreshAt = now;
        pollUnreadCountOrSync();
      }
      scheduleNextPoll();
    };

    const handleOnline = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        fetchFullNotifications();
        scheduleNextPoll();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('online', handleOnline);

    return () => {
      isMounted = false;
      if (pollTimerRef.current) {
        clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleWindowFocus);
      window.removeEventListener('online', handleOnline);
    };
  }, [isAuthenticated]);

  const handleMarkAsRead = async (notifId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    pendingReadIdsRef.current.add(notifId);
    setNotifications((prev) =>
      prev.map((n) => (n._id === notifId || (n as any).id === notifId ? { ...n, read: true } : n))
    );
    setUnreadCount((c) => Math.max(0, c - 1));
    try {
      await apiFetch(`/api/admin/notifications/${notifId}/read`, { method: 'PATCH' });
    } catch {
      // Retain optimistic state; reconciliation will happen on next successful poll
    }
  };

  const handleMarkAllAsRead = async () => {
    notifications.forEach((n) => pendingReadIdsRef.current.add(n._id || (n as any).id));
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);
    try {
      await apiFetch('/api/admin/notifications/mark-all-read', { method: 'POST' });
    } catch {
      // Retain optimistic state
    }
  };

  const handleNotificationClick = (notif: any) => {
    if (!notif.read) {
      handleMarkAsRead(notif._id);
    }
    setNotificationsOpen(false);

    if (notif.type?.startsWith('order') || notif.type?.startsWith('shipping') || notif.type?.startsWith('return')) {
      router.push('/admin/orders');
    } else if (notif.type?.startsWith('payment') || notif.type?.startsWith('refund')) {
      router.push('/admin/payments');
    } else if (notif.type === 'inventory_alert') {
      router.push('/admin/inventory');
    }
  };

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case 'order_created':
        return <ShoppingBag className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />;
      case 'payment_success':
        return <CreditCard className="w-4 h-4 text-[#5146E5] dark:text-[#818CF8] shrink-0" />;
      case 'payment_failed':
        return <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />;
      case 'refund_requested':
        return <RotateCcw className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />;
      case 'refund_approved':
        return <CheckCircle2 className="w-4 h-4 text-[#5146E5] dark:text-[#818CF8] shrink-0" />;
      case 'refund_initiated':
        return <RotateCcw className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />;
      case 'refund_processed':
        return <RotateCcw className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />;
      case 'return_rejected':
        return <X className="w-4 h-4 text-rose-500 shrink-0" />;
      case 'shipping_dispatched':
      case 'shipping_delivered':
        return <Truck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />;
      case 'order_cancelled':
      case 'order_returned':
        return <X className="w-4 h-4 text-rose-500 shrink-0" />;
      case 'inventory_alert':
        return <Boxes className="w-4 h-4 text-amber-500 shrink-0" />;
      default:
        return <Bell className="w-4 h-4 text-[#5146E5] shrink-0" />;
    }
  };

  const formatTimeAgo = (dateStr: string) => {
    try {
      const date = new Date(dateStr);
      const now = new Date();
      const diffMs = now.getTime() - date.getTime();
      const diffMins = Math.floor(diffMs / 60000);
      if (diffMins < 1) return 'Just now';
      if (diffMins < 60) return `${diffMins}m ago`;
      const diffHours = Math.floor(diffMins / 60);
      if (diffHours < 24) return `${diffHours}h ago`;
      const diffDays = Math.floor(diffHours / 24);
      return `${diffDays}d ago`;
    } catch {
      return '';
    }
  };

  const isLoginPage = pathname === '/admin/login' || pathname?.startsWith('/admin/login');

  useEffect(() => {
    if (isLoginPage) return;

    let cancelled = false;
    const controller = new AbortController();

    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const urlToken = urlParams.get('admin_token');
      if (urlToken) {
        try {
          localStorage.setItem('zimor_admin_token', urlToken);
        } catch {
          // Ignore storage error
        }
        window.history.replaceState({}, '', pathname || '/admin');
      } else if (isAuthenticated && Date.now() - lastAuthVerifiedAtRef.current < 60_000) {
        // Recently verified in this session; avoid redundant /api/auth/me on rapid sub-route switches
        return;
      }
    }

    apiFetch('/api/auth/me', { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error('Not authenticated');
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        if (data.authenticated && data.user) {
          lastAuthVerifiedAtRef.current = Date.now();
          setIsAuthenticated(true);
          setAdminUser(data.user);
        } else {
          lastAuthVerifiedAtRef.current = 0;
          setIsAuthenticated(false);
          router.replace('/admin/login');
        }
      })
      .catch((err) => {
        if (cancelled || err?.name === 'AbortError') return;
        lastAuthVerifiedAtRef.current = 0;
        setIsAuthenticated(false);
        router.replace('/admin/login');
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [isLoginPage, isAuthenticated, pathname, router]);

  // Global Cmd+K / Ctrl+K focuses the active admin page's primary search input
  useEffect(() => {
    if (isLoginPage || typeof window === 'undefined') return;
    const focusPageSearch = () => {
      const target = document.querySelector(
        'main input[type="text"]:not([readonly]), main input[type="search"]:not([readonly])'
      ) as HTMLInputElement | null;
      if (target) {
        target.focus();
        target.select?.();
      }
    };
    const handleGlobalKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        focusPageSearch();
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, [isLoginPage]);

  const handleLogout = async () => {
    lastAuthVerifiedAtRef.current = 0;
    setIsAuthenticated(false);
    setAdminUser(null);
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch { }
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem('zimor_admin_token');
      } catch {
        // Ignore storage error
      }
    }
    router.replace('/admin/login');
  };

  if (isLoginPage) {
    return <>{children}</>;
  }

  if (isAuthenticated === null) {
    return (
      <div
        className={`min-h-screen flex items-center justify-center p-6 admin-panel-theme ${isDark ? 'bg-[#121824] text-[#E2E8F0]' : 'bg-[#F1F5F9] text-[#1C2434]'
          }`}
      >
        <div className="w-8 h-8 border-2 border-[#5146E5] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div
        className={`min-h-screen flex items-center justify-center p-6 admin-panel-theme ${isDark ? 'bg-[#121824] text-[#E2E8F0]' : 'bg-[#F1F5F9] text-[#1C2434]'
          }`}
      >
        <div className="flex flex-col items-center gap-4 text-center max-w-sm">
          <div className="w-8 h-8 border-2 border-current border-t-transparent rounded-full animate-spin text-[#5146E5]" />
          <div>
            <p className="text-sm font-semibold">Redirecting to Admin Login...</p>
            <p className="text-xs opacity-60 mt-1">Please sign in to access the control portal.</p>
          </div>
          <Link
            href="/admin/login"
            className="px-4 py-2 bg-[#5146E5] hover:bg-[#4338CA] text-white font-medium text-xs rounded-lg transition-colors shadow-xs mt-2"
          >
            Go to Admin Login
          </Link>
        </div>
      </div>
    );
  }

  let activeLabel = 'Dashboard';
  for (const sec of NAV_SECTIONS) {
    for (const item of sec.items) {
      if (item.href === pathname) {
        activeLabel = item.label;
        break;
      }
    }
  }

  return (
    <div
      className={`min-h-screen flex flex-col lg:flex-row admin-panel-theme transition-colors duration-150 ${isDark ? 'bg-[#121824] text-[#E2E8F0]' : 'bg-[#F1F5F9] text-[#1C2434]'
        }`}
    >
      {/* Mobile Sidebar Overlay */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-xs z-40 lg:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Desktop Spacer: reserves collapsed sidebar width (72px) so dashboard content never shifts on hover */}
      <div className="hidden lg:block w-[72px] shrink-0" />

      {/* TailAdmin Clean Modern SaaS Sidebar with Hover-Based Smooth Expand & Collapse */}
      <aside
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        className={`fixed top-0 left-0 h-screen z-50 flex flex-col shrink-0 border-r transition-all duration-300 ease-in-out ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          } ${isExpanded ? 'w-64 shadow-2xl' : 'w-64 lg:w-[72px] shadow-none'
          } ${isDark ? 'bg-[#1E1C1A] border-[#2E3A47]' : 'bg-white border-[#E2E8F0]'
          }`}
      >
        {/* Brand Header */}
        <div
          className={`h-16 flex items-center border-b shrink-0 relative transition-all duration-300 ${
            isExpanded ? 'px-4 justify-center' : 'px-0 justify-center'
          } ${isDark ? 'border-[#2E3A47]' : 'border-[#E2E8F0]'}`}
        >
          <Link
            href="/admin"
            className="relative flex items-center justify-center w-full h-full min-w-0 overflow-hidden"
            title="ZIMOR"
          >
            {/* Collapsed Sidebar State: Compact ZIMOR "Z" symbol inside its existing black square */}
            <div
              className={`absolute inset-0 flex items-center justify-center transition-all duration-300 ease-in-out ${
                isExpanded || isSidebarOpen
                  ? 'opacity-0 scale-90 pointer-events-none'
                  : 'opacity-100 scale-100 pointer-events-auto'
              }`}
            >
              <div className="w-9 h-9 flex items-center justify-center shrink-0">
                <Image
                  src="/favicon.svg"
                  alt="Zimor World"
                  width={36}
                  height={36}
                  className="w-9 h-9 object-contain rounded-lg shadow-xs"
                  priority
                />
              </div>
            </div>

            {/* Expanded Sidebar State: Full ZIMOR wordmark, centered without subtitle */}
            <div
              className={`absolute inset-0 flex items-center justify-center transition-all duration-300 ease-in-out ${
                isExpanded || isSidebarOpen
                  ? 'opacity-100 scale-100 pointer-events-auto'
                  : 'opacity-0 scale-90 pointer-events-none'
              }`}
            >
              <div className="relative flex items-center justify-center h-7 max-w-[170px] w-auto">
                <Image
                  src={isDark ? '/logo-white.png' : '/logo.png'}
                  alt="Zimor World"
                  width={1019}
                  height={231}
                  className="h-7 w-auto max-w-full object-contain"
                  priority
                />
              </div>
            </div>
          </Link>

          {/* Close button on mobile */}
          <button
            onClick={() => setIsSidebarOpen(false)}
            className="lg:hidden absolute right-3 p-1.5 rounded-md text-[#64748B] hover:text-[#1C2434] dark:hover:text-white z-10"
            aria-label="Close menu"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Touch toggle button on touch-enabled devices at desktop widths (only when expanded so it never overlaps collapsed Z icon) */}
          {isTouchDevice && isExpanded && (
            <button
              onClick={() => setIsExpandedMobile(!isExpandedMobile)}
              className="hidden lg:flex absolute right-3 p-1.5 rounded-md text-[#64748B] hover:text-[#1C2434] dark:hover:text-white z-10"
              aria-label={isExpandedMobile ? 'Collapse sidebar' : 'Expand sidebar'}
              title={isExpandedMobile ? 'Collapse sidebar' : 'Expand sidebar'}
            >
              <Menu className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Navigation Sections */}
        <div className="flex-1 overflow-y-auto px-2 lg:px-2.5 py-4 space-y-4 scrollbar-thin overflow-x-hidden">
          {NAV_SECTIONS.map((section) => (
            <div key={section.title} className="space-y-1">
              {/* Section Header: visible when expanded; subtle divider line when collapsed */}
              <div className="px-2">
                <p
                  className={`text-[11px] font-semibold text-[#8A99AD] dark:text-[#64748B] uppercase tracking-wider transition-all duration-200 whitespace-nowrap overflow-hidden ${isExpanded ? 'opacity-100 max-h-6 mb-1.5' : 'opacity-0 max-h-0 hidden'
                    } ${isSidebarOpen ? 'opacity-100 max-h-6 mb-1.5 !block' : ''}`}
                >
                  {section.title}
                </p>
                {!isExpanded && !isSidebarOpen && (
                  <div className="h-px my-2 mx-1 bg-[#E2E8F0] dark:bg-[#2E3A47]/60" />
                )}
              </div>

              {section.items.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href;

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => {
                      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                        setIsSidebarOpen(false);
                      }
                    }}
                    title={!isExpanded && !isSidebarOpen ? item.label : undefined}
                    className={`group flex items-center justify-between rounded-lg text-sm font-medium transition-all ${isActive
                      ? 'bg-[#EEF0FF] dark:bg-[#5146E5]/20 text-[#5146E5] dark:text-[#818CF8] font-semibold'
                      : isDark
                        ? 'text-[#94A3B8] hover:text-white hover:bg-[#252E3E]/70'
                        : 'text-[#64748B] hover:text-[#1C2434] hover:bg-[#F1F5F9]'
                      } ${isExpanded || isSidebarOpen
                        ? 'px-3 py-2.5'
                        : 'px-0 py-2.5 justify-center'
                      }`}
                  >
                    <div
                      className={`flex items-center gap-3 min-w-0 ${isExpanded || isSidebarOpen ? 'flex-1' : 'justify-center'
                        }`}
                    >
                      <Icon
                        className={`w-5 h-5 shrink-0 transition-colors ${isActive
                          ? 'text-[#5146E5] dark:text-[#818CF8]'
                          : 'text-[#64748B] dark:text-[#94A3B8] group-hover:text-[#1C2434] dark:group-hover:text-white'
                          }`}
                      />
                      <span
                        className={`truncate whitespace-nowrap transition-all duration-200 ${isExpanded || isSidebarOpen
                          ? 'opacity-100 max-w-[150px]'
                          : 'opacity-0 max-w-0 hidden'
                          }`}
                      >
                        {item.label}
                      </span>
                    </div>

                    {(isExpanded || isSidebarOpen) && item.badge && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full font-semibold bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400 shrink-0">
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}

          {/* Storefront Link */}
          <div className="pt-2">
            {isExpanded || isSidebarOpen ? (
              <a
                href="/"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-2 px-3 bg-white dark:bg-[#1E1C1A] border border-[#E2E8F0] dark:border-[#2E3A47] hover:border-[#5146E5] text-[#1C2434] dark:text-white rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>View Live Storefront</span>
              </a>
            ) : (
              <a
                href="/"
                target="_blank"
                rel="noopener noreferrer"
                className="w-10 h-10 mx-auto rounded-lg flex items-center justify-center border border-[#E2E8F0] dark:border-[#2E3A47] hover:border-[#5146E5] text-[#64748B] dark:text-[#94A3B8] hover:text-[#1C2434] dark:hover:text-white transition-colors"
                title="View Live Storefront"
                aria-label="View Live Storefront"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
            )}
          </div>
        </div>

        {/* Sidebar Footer: Admin Profile */}
        <div
          className={`border-t shrink-0 transition-all duration-300 ${isExpanded || isSidebarOpen ? 'p-3.5' : 'p-2'
            } ${isDark ? 'border-[#2E3A47] bg-[#1E1C1A]' : 'border-[#E2E8F0] bg-white'}`}
        >
          {isExpanded || isSidebarOpen ? (
            <div
              className={`flex items-center justify-between p-2 rounded-lg border ${isDark ? 'bg-[#252E3E]/50 border-[#2E3A47]' : 'bg-[#F8FAFC] border-[#E2E8F0]'
                }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 bg-[#5146E5] text-white">
                  {adminUser?.email ? adminUser.email[0].toUpperCase() : 'Z'}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate leading-tight text-[#1C2434] dark:text-white">
                    {adminUser?.name || 'Administrator'}
                  </p>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] truncate leading-tight mt-0.5">
                    {adminUser?.email || 'admin@zimorworld.com'}
                  </p>
                </div>
              </div>

              <button
                onClick={handleLogout}
                title="Sign Out"
                className="p-1.5 rounded-md text-[#64748B] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div
              className="w-9 h-9 mx-auto rounded-full bg-[#5146E5] text-white flex items-center justify-center font-bold text-xs cursor-pointer shadow-xs"
              title={`${adminUser?.name || 'Administrator'} (${adminUser?.email || 'admin@zimorworld.com'})`}
            >
              {adminUser?.email ? adminUser.email[0].toUpperCase() : 'Z'}
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        {/* TailAdmin Top Navbar */}
        <header
          className={`h-16 px-6 sm:px-8 flex items-center justify-between border-b shrink-0 sticky top-0 z-30 backdrop-blur-md ${isDark ? 'bg-[#1E1C1A]/95 border-[#2E3A47]' : 'bg-white/95 border-[#E2E8F0]'
            }`}
        >
          {/* Left: Mobile Toggle & Quick Search */}
          <div className="flex items-center gap-4">
            <button
              onClick={() => setIsSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-[#64748B]"
              aria-label="Open sidebar"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Header Search Input matching TailAdmin screenshot */}
            <div className="hidden sm:flex items-center relative w-72">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search or type command..."
                readOnly
                onClick={() => {
                  const searchInput = document.querySelector(
                    'main input[type="text"]:not([readonly]), main input[type="search"]:not([readonly])'
                  ) as HTMLInputElement | null;
                  if (searchInput) {
                    searchInput.focus();
                    searchInput.select?.();
                  }
                }}
                className={`w-full pl-9 pr-12 py-1.5 rounded-lg text-sm border focus:outline-none transition-colors cursor-pointer ${isDark
                  ? 'bg-[#252E3E] border-[#2E3A47] text-[#E2E8F0] placeholder-[#78726C]'
                  : 'bg-[#F1F5F9] border-transparent text-[#1C2434] placeholder-[#94A3B8]'
                  }`}
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono px-1.5 py-0.5 rounded border border-[#E2E8F0] dark:border-[#2E3A47] text-[#64748B] dark:text-[#94A3B8] bg-white dark:bg-[#1E1C1A]">
                ⌘K
              </span>
            </div>
          </div>

          {/* Right: Notifications, Theme Switcher, Quick Profile */}
          <div className="flex items-center gap-3">
            {/* Theme Toggle Button */}
            <button
              onClick={toggleTheme}
              aria-label={`Switch to ${isDark ? 'Light' : 'Dark'} mode`}
              className={`p-2 rounded-lg border text-sm transition-colors cursor-pointer ${isDark
                ? 'bg-[#252E3E] border-[#2E3A47] text-amber-400 hover:text-white'
                : 'bg-white border-[#E2E8F0] text-[#64748B] hover:text-[#1C2434]'
                }`}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Notifications Menu */}
            <div className="relative" ref={dropdownRef}>
              <button
                onClick={() => setNotificationsOpen(!notificationsOpen)}
                className={`relative p-2 rounded-lg border text-sm transition-colors cursor-pointer ${isDark
                  ? 'bg-[#252E3E] border-[#2E3A47] text-[#E2E8F0]'
                  : 'bg-white border-[#E2E8F0] text-[#64748B] hover:text-[#1C2434]'
                  }`}
                title="Notifications"
                aria-label="View notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#5146E5] text-white text-[10px] font-bold flex items-center justify-center leading-none shadow-xs">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <div
                  className={`absolute right-0 mt-2 w-[calc(100vw-2rem)] max-w-80 sm:w-96 sm:max-w-none rounded-xl border p-4 z-50 shadow-2xl ${isDark ? 'bg-[#1E1C1A] border-[#2E3A47]' : 'bg-white border-[#E2E8F0]'
                    }`}
                >
                  <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-inherit">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#1C2434] dark:text-white">
                        Notifications
                      </span>
                      {unreadCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#EEF0FF] dark:bg-[#5146E5]/20 text-[#5146E5] dark:text-[#818CF8]">
                          {unreadCount} New
                        </span>
                      )}
                    </div>
                    {unreadCount > 0 && (
                      <button
                        onClick={handleMarkAllAsRead}
                        className="text-[11px] font-medium text-[#5146E5] dark:text-[#818CF8] hover:underline flex items-center gap-1 cursor-pointer"
                        title="Mark all notifications as read"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>Mark all read</span>
                      </button>
                    )}
                  </div>

                  {notifications.length === 0 ? (
                    <div className="py-7 text-center">
                      <CheckCircle2 className="w-6 h-6 mx-auto text-emerald-600 mb-2 opacity-80" />
                      <p className="text-sm font-medium text-[#1C2434] dark:text-white">All Caught Up</p>
                      <p className="text-xs text-[#64748B] mt-0.5">No pending notifications or business alerts</p>
                    </div>
                  ) : (
                    <div className="max-h-80 overflow-y-auto space-y-2 pr-1 scrollbar-thin text-left">
                      {notifications.map((notif) => (
                        <div
                          key={notif._id}
                          onClick={() => handleNotificationClick(notif)}
                          className={`p-2.5 rounded-lg flex items-start gap-3 cursor-pointer transition-colors text-left relative group ${!notif.read
                            ? isDark
                              ? 'bg-[#5146E5]/15 border border-[#5146E5]/30'
                              : 'bg-[#EEF0FF] border border-[#5146E5]/20'
                            : isDark
                              ? 'bg-[#252E3E]/40 hover:bg-[#252E3E]/80 border border-transparent'
                              : 'bg-[#F8FAFC] hover:bg-gray-100 border border-transparent'
                            }`}
                        >
                          <div className="mt-0.5 shrink-0">
                            {getNotificationIcon(notif.type)}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-1">
                              <p className={`text-xs font-semibold truncate ${!notif.read ? 'text-[#1C2434] dark:text-white font-bold' : 'text-[#64748B] dark:text-[#94A3B8]'}`}>
                                {notif.title}
                              </p>
                              <span className="text-[10px] text-[#94A3B8] shrink-0">
                                {formatTimeAgo(notif.createdAt)}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] line-clamp-2 mt-0.5 leading-relaxed">
                              {notif.message}
                            </p>
                          </div>

                          {!notif.read && (
                            <button
                              onClick={(e) => handleMarkAsRead(notif._id, e)}
                              className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 p-1 text-[#64748B] hover:text-[#5146E5] transition-opacity shrink-0"
                              title="Mark as read"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Profile Dropdown Badge (TailAdmin Header Match) */}
            <div className="flex items-center gap-2 pl-2">
              <div className="w-8 h-8 rounded-full bg-[#5146E5] text-white flex items-center justify-center font-bold text-xs">
                {adminUser?.email ? adminUser.email[0].toUpperCase() : 'Z'}
              </div>
              <div className="hidden md:block text-left">
                <p className="text-sm font-medium leading-none text-[#1C2434] dark:text-white">
                  {adminUser?.name || 'Administrator'}
                </p>
              </div>
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-6 sm:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <AdminThemeProvider>
      <AdminLayoutInner>{children}</AdminLayoutInner>
    </AdminThemeProvider>
  );
}
