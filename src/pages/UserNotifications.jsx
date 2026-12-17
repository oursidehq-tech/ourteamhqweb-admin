import { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, doc, getDocs, orderBy, query, updateDoc, where } from 'firebase/firestore';
import { db } from '../config/firebase';
import { useClub } from '../context/ClubContext';
import { useAuth } from '../context/AuthContext';
import { complianceService } from '../services/complianceService';
import { 
  Bell, 
  RefreshCw, 
  Search, 
  CheckCircle2, 
  Clock, 
  Users, 
  AlertTriangle, 
  ClipboardList, 
  ShoppingBag, 
  ArrowRight,
  Check,
  CheckCheck,
  Mail
} from 'lucide-react';

/**
 * Concept-aligned member notifications view matching Image 8.
 * Groups updates into Today / Yesterday / Earlier with category filters and direct action links.
 */
export default function UserNotifications() {
  const { selectedClubId, selectedClub, loading: clubLoading } = useClub();
  const { user, profile } = useAuth();
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState([]);
  const [liveAlerts, setLiveAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('all'); // all, unread, compliance, teams, duties, orders
  const [readIds, setReadIds] = useState(() => {
    try { return JSON.parse(localStorage.getItem('readNotifications') || '[]'); } catch { return []; }
  });
  const [unreadIds, setUnreadIds] = useState(() => {
    try { return JSON.parse(localStorage.getItem('unreadNotifications') || '[]'); } catch { return []; }
  });
  const [justToggledId, setJustToggledId] = useState(null);

  const sampleNotifications = useMemo(() => [
    {
      id: 'sample-notif-1',
      type: 'compliance',
      subType: 'approved',
      title: 'Working With Children Check approved',
      message: 'Your WWCC certificate has been verified by the club administrator.',
      timeLabel: 'Today • 2:15 pm',
      groupKey: 'today',
      actionText: 'View requirement',
      actionUrl: '/user-compliance',
      isUnreadDefault: true
    },
    {
      id: 'sample-notif-2',
      type: 'compliance',
      subType: 'expiring',
      title: 'CPR Certificate expiring soon',
      message: 'Your CPR certificate expires on 25 Nov 2026. Please submit an updated copy.',
      timeLabel: 'Today • 9:30 am',
      groupKey: 'today',
      actionText: 'Renew certificate',
      actionUrl: '/user-compliance',
      isUnreadDefault: true
    },
    {
      id: 'sample-notif-3',
      type: 'teams',
      subType: 'training_update',
      title: 'U17 Nev Blair training time updated',
      message: 'Training on Tuesday 9 Feb has been moved to 5:30–6:30 pm at Main Oval.',
      timeLabel: 'Yesterday • 4:10 pm',
      groupKey: 'yesterday',
      actionText: 'View team update',
      actionUrl: '/user-teams?tab=updates',
      isUnreadDefault: false
    },
    {
      id: 'sample-notif-4',
      type: 'compliance',
      subType: 'rejected',
      title: 'First Aid Certificate requires resubmission',
      message: 'Image was blurry and expiry date was not visible. Please re-upload a clear copy.',
      timeLabel: 'Yesterday • 11:00 am',
      groupKey: 'yesterday',
      actionText: 'Resubmit evidence',
      actionUrl: '/user-compliance',
      isUnreadDefault: false
    },
    {
      id: 'sample-notif-5',
      type: 'duties',
      subType: 'duty_assigned',
      title: 'Volunteer duty assigned: Canteen helper',
      message: 'You have been assigned to Canteen helper on Sat 6 Feb, 10:30–11:00 am.',
      timeLabel: 'Yesterday • 8:45 am',
      groupKey: 'yesterday',
      actionText: 'View my duty',
      actionUrl: '/user-tasks',
      isUnreadDefault: false
    }
  ], []);

  const cleanDash = (s) => String(s || '').replace(/â€“/g, '–').replace(/â€”/g, '—').replace(/â€¢/g, '•');

  const fetchNotifications = async () => {
    if (!selectedClubId) { setLoading(false); return; }
    setLoading(true);
    try {
      const col = collection(db, 'clubs', selectedClubId, 'notifications');
      const fetchNotifSnap = async () => {
        try {
          return await getDocs(query(col, orderBy('createdAt', 'desc')));
        } catch {
          if (user?.uid) {
            return await getDocs(query(col, where('recipientId', 'in', [user.uid, 'all'])));
          }
          return { docs: [] };
        }
      };

      const [snap, compList, eventsSnap, tasksSnap] = await Promise.all([
        fetchNotifSnap(),
        complianceService.getStaffCompliance(selectedClubId).catch(() => []),
        getDocs(collection(db, 'clubs', selectedClubId, 'events')).catch(() => ({ docs: [] })),
        getDocs(collection(db, 'clubs', selectedClubId, 'tasks')).catch(() => ({ docs: [] })),
      ]);

      const loaded = snap.docs
        .map(d => {
          const data = d.data();
          const titleLower = String(data.title || '').toLowerCase();
          let inferredType = data.type || data.category || 'general';
          if (inferredType === 'general') {
            if (titleLower.includes('order')) inferredType = 'orders';
            else if (titleLower.includes('compliance') || titleLower.includes('wwcc') || titleLower.includes('cpr') || titleLower.includes('first aid')) inferredType = 'compliance';
            else if (titleLower.includes('match') || titleLower.includes('training') || titleLower.includes('fixture') || titleLower.includes('team')) inferredType = 'teams';
            else if (titleLower.includes('task') || titleLower.includes('duty') || titleLower.includes('shift') || titleLower.includes('reminder')) inferredType = 'duties';
          }
          const inferredAction = data.actionText ? { actionText: data.actionText, actionUrl: data.actionUrl } : (
            inferredType === 'orders' ? { actionText: 'View my orders', actionUrl: '/my-orders' } :
            inferredType === 'compliance' ? { actionText: 'View compliance', actionUrl: '/user-compliance' } :
            inferredType === 'teams' ? { actionText: 'View schedule', actionUrl: '/user-teams' } :
            inferredType === 'duties' ? { actionText: 'View duties', actionUrl: '/user-tasks' } :
            { actionText: 'Open club feed', actionUrl: '/dashboard' }
          );
          return {
            id: d.id,
            ...data,
            type: inferredType,
            message: cleanDash(data.message || data.body || data.description || data.details || `Update from ${selectedClub?.name || 'your club'}.`),
            actionText: inferredAction.actionText,
            actionUrl: inferredAction.actionUrl,
          };
        })
        .sort((a, b) => {
          const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : new Date(a.createdAt || 0).getTime();
          const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : new Date(b.createdAt || 0).getTime();
          return (tb || 0) - (ta || 0);
        });
      setNotifications(loaded);

      // Build live club alerts from real Firestore compliance, upcoming fixtures, and assigned duties
      const synthesized = [];
      const myUid = user?.uid;
      const myEmail = String(user?.email || '').trim().toLowerCase();
      const myName = String(profile?.displayName || user?.displayName || '').trim().toLowerCase();

      // 1. Live Compliance Alerts for current user
      (compList || []).forEach(rec => {
        const isMine = (myUid && (rec.uid === myUid || rec.userId === myUid || rec.memberId === myUid)) ||
          (myEmail && String(rec.email || rec.userEmail || '').trim().toLowerCase() === myEmail) ||
          (myName && String(rec.name || rec.memberName || rec.userName || '').trim().toLowerCase() === myName);
        if (!isMine) return;
        const calc = complianceService.calculateStatus(rec, rec);
        const docName = rec.document || rec.requirement || rec.formTitle || rec.title || 'Compliance Certificate';
        const expText = rec.expiryDate || rec.expiry ? ` (expires ${rec.expiryDate || rec.expiry})` : '';
        if (calc === 'Expired' || calc === 'Rejected') {
          synthesized.push({
            id: `live-comp-${rec.id}`,
            type: 'compliance',
            subType: 'rejected',
            title: `${docName} ${calc.toLowerCase()}`,
            message: `Your ${docName} requires attention${expText}. Please upload an updated copy.`,
            timeLabel: 'Action required',
            groupKey: 'today',
            actionText: 'Renew certificate',
            actionUrl: '/user-compliance',
            isUnreadDefault: true,
          });
        } else if (calc === 'Expiring soon') {
          synthesized.push({
            id: `live-comp-${rec.id}`,
            type: 'compliance',
            subType: 'expiring',
            title: `${docName} expiring soon`,
            message: `Your ${docName} is expiring soon${expText}. Submit a renewal when ready.`,
            timeLabel: 'Renewal reminder',
            groupKey: 'today',
            actionText: 'Renew certificate',
            actionUrl: '/user-compliance',
            isUnreadDefault: true,
          });
        } else if (calc === 'Current') {
          synthesized.push({
            id: `live-comp-${rec.id}`,
            type: 'compliance',
            subType: 'approved',
            title: `${docName} approved`,
            message: `Your ${docName} is verified and current${expText}.`,
            timeLabel: 'Verified',
            groupKey: 'today',
            actionText: 'View requirement',
            actionUrl: '/user-compliance',
            isUnreadDefault: false,
          });
        }
      });

      // 2. Live Upcoming Match / Fixture Alerts
      const todayIso = new Date().toISOString().slice(0, 10);
      const upcomingFixtures = eventsSnap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(e => !e.isDeleted && ['match', 'game', 'fixture'].includes(String(e.type || e.category || '').toLowerCase()) && (e.date || '') >= todayIso)
        .sort((a, b) => (a.date || '').localeCompare(b.date || ''))
        .slice(0, 4);

      upcomingFixtures.forEach(ev => {
        const matchTitle = ev.title || (ev.teamName && ev.opponent ? `${ev.teamName} vs ${ev.opponent}` : 'Club Fixture');
        const timePart = ev.startTime || ev.time ? ` • ${ev.startTime || ev.time}` : '';
        const venuePart = ev.location || ev.venue ? ` at ${cleanDash(ev.location || ev.venue)}` : '';
        synthesized.push({
          id: `live-match-${ev.id}`,
          type: 'teams',
          subType: 'training_update',
          title: `Upcoming fixture: ${cleanDash(matchTitle)}`,
          message: `Scheduled for ${ev.date}${timePart}${venuePart}.`,
          timeLabel: ev.date,
          groupKey: 'today',
          actionText: 'View match',
          actionUrl: '/user-teams',
          isUnreadDefault: true,
        });
      });

      // 3. Live Pending Duty / Task Alerts
      const pendingTasks = tasksSnap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(t => String(t.status || '').toLowerCase() !== 'completed' && (
          t.assigneeId === myUid ||
          t.assignedUserId === myUid ||
          (myName && String(t.assigneeName || '').trim().toLowerCase() === myName) ||
          t.openToAll === true
        ))
        .slice(0, 4);

      pendingTasks.forEach(t => {
        synthesized.push({
          id: `live-task-${t.id}`,
          type: 'duties',
          subType: 'duty_assigned',
          title: `Task assigned: ${t.title}`,
          message: t.description || t.source || 'View details in Duties & Shifts.',
          timeLabel: t.dueDate || t.startDate || 'Assigned',
          groupKey: 'today',
          actionText: 'View my duty',
          actionUrl: '/user-tasks',
          isUnreadDefault: true,
        });
      });

      setLiveAlerts(synthesized);
    } catch (err) {
      console.error('Error fetching notifications:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!clubLoading && selectedClubId) {
      fetchNotifications();
    }
  }, [clubLoading, selectedClubId, user?.uid, profile?.displayName]);

  // Combine Firestore notifications + live club alerts (zero seeded demo items)
  const allItems = useMemo(() => {
    const combined = [...notifications, ...liveAlerts];
    return combined.map(item => {
      const isExplicitlyUnread = unreadIds.includes(item.id);
      const isExplicitlyRead = readIds.includes(item.id);
      const isUnread = isExplicitlyUnread
        ? true
        : isExplicitlyRead
          ? false
          : (item.isUnreadDefault || item.status === 'unread' || item.read === false);
      return {
        ...item,
        isUnread
      };
    });
  }, [notifications, liveAlerts, readIds, unreadIds]);

  const filtered = useMemo(() => {
    return allItems.filter(n => {
      // Category filter
      if (activeCategory === 'unread' && !n.isUnread) return false;
      if (activeCategory === 'compliance' && n.type !== 'compliance') return false;
      if (activeCategory === 'teams' && n.type !== 'teams' && n.type !== 'training') return false;
      if (activeCategory === 'duties' && n.type !== 'duties' && n.type !== 'duty') return false;
      if (activeCategory === 'orders' && n.type !== 'orders' && n.type !== 'order') return false;

      // Search filter
      if (search.trim()) {
        const query = search.toLowerCase();
        const title = (n.title || '').toLowerCase();
        const msg = (n.message || '').toLowerCase();
        return title.includes(query) || msg.includes(query);
      }

      return true;
    });
  }, [allItems, activeCategory, search]);

  const persistReadState = (nextRead, nextUnread) => {
    setReadIds(nextRead);
    setUnreadIds(nextUnread);
    localStorage.setItem('readNotifications', JSON.stringify(nextRead));
    localStorage.setItem('unreadNotifications', JSON.stringify(nextUnread));
  };

  const setItemReadState = async (id, markAsRead) => {
    const nextRead = markAsRead
      ? Array.from(new Set([...readIds, id]))
      : readIds.filter(x => x !== id);
    const nextUnread = markAsRead
      ? unreadIds.filter(x => x !== id)
      : Array.from(new Set([...unreadIds, id]));
    persistReadState(nextRead, nextUnread);

    if (selectedClubId && !String(id).startsWith('sample-') && !String(id).startsWith('live-')) {
      try {
        await updateDoc(doc(db, 'clubs', selectedClubId, 'notifications', id), {
          read: markAsRead,
          status: markAsRead ? 'read' : 'unread',
        });
        setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: markAsRead, status: markAsRead ? 'read' : 'unread' } : n));
      } catch {
        // Local state still persists if Firestore update is restricted
      }
    }
  };

  const markRead = (id) => setItemReadState(id, true);

  const toggleReadStatus = (notif, e) => {
    e?.stopPropagation();
    setJustToggledId(notif.id);
    setTimeout(() => {
      setJustToggledId(curr => (curr === notif.id ? null : curr));
    }, 450);
    setItemReadState(notif.id, notif.isUnread);
  };

  const markAllRead = async () => {
    const targetIds = filtered.map(n => n.id);
    const nextRead = Array.from(new Set([...readIds, ...targetIds]));
    const nextUnread = unreadIds.filter(id => !targetIds.includes(id));
    persistReadState(nextRead, nextUnread);

    if (selectedClubId) {
      const realIds = targetIds.filter(id => !String(id).startsWith('sample-') && !String(id).startsWith('live-'));
      await Promise.all(realIds.map(id =>
        updateDoc(doc(db, 'clubs', selectedClubId, 'notifications', id), { read: true, status: 'read' }).catch(() => {})
      ));
      setNotifications(prev => prev.map(n => realIds.includes(n.id) ? { ...n, read: true, status: 'read' } : n));
    }
  };

  const unreadCount = allItems.filter(n => n.isUnread).length;

  const handleActionClick = (notif) => {
    markRead(notif.id);
    if (notif.actionUrl) {
      let target = notif.actionUrl;
      if (target.startsWith('/my-compliance')) {
        target = target.replace('/my-compliance', '/user-compliance');
      } else if (target.startsWith('/my-teams')) {
        target = target.replace('/my-teams', '/user-teams');
      }
      navigate(target);
    }
  };

  // Group by Today, Yesterday, Earlier
  const groupedNotifications = useMemo(() => {
    const groups = {
      Today: [],
      Yesterday: [],
      Earlier: []
    };

    filtered.forEach(item => {
      if (item.groupKey === 'today') {
        groups.Today.push(item);
      } else if (item.groupKey === 'yesterday') {
        groups.Yesterday.push(item);
      } else if (item.createdAt) {
        // dynamically check if date is today or yesterday
        const date = item.createdAt.toDate ? item.createdAt.toDate() : new Date(item.createdAt);
        const now = new Date();
        const isToday = date.toDateString() === now.toDateString();
        const yesterday = new Date(now);
        yesterday.setDate(yesterday.getDate() - 1);
        const isYesterday = date.toDateString() === yesterday.toDateString();

        if (isToday) groups.Today.push(item);
        else if (isYesterday) groups.Yesterday.push(item);
        else groups.Earlier.push(item);
      } else {
        groups.Earlier.push(item);
      }
    });

    return groups;
  }, [filtered]);

  const renderIcon = (n) => {
    if (n.subType === 'approved' || (n.type === 'compliance' && n.title?.includes('approved'))) {
      return (
        <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#10B981', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}>
          <CheckCircle2 size={22} />
        </div>
      );
    }
    if (n.subType === 'expiring' || n.title?.includes('expiring')) {
      return (
        <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#F59E0B', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}>
          <Clock size={20} />
        </div>
      );
    }
    if (n.type === 'teams' || n.type === 'training' || n.title?.includes('training') || n.title?.includes('team')) {
      return (
        <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#0D9488', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}>
          <Users size={20} />
        </div>
      );
    }
    if (n.subType === 'rejected' || n.title?.includes('resubmission') || n.title?.includes('rejected')) {
      return (
        <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#EF4444', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}>
          <AlertTriangle size={20} />
        </div>
      );
    }
    if (n.type === 'duties' || n.type === 'duty' || n.title?.includes('duty')) {
      return (
        <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#6B7280', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}>
          <ClipboardList size={20} />
        </div>
      );
    }
    if (n.type === 'orders' || n.type === 'order') {
      return (
        <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#8B5CF6', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}>
          <ShoppingBag size={20} />
        </div>
      );
    }
    return (
      <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#0D9488', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}>
        <Bell size={20} />
      </div>
    );
  };

  if (clubLoading) {
    return (
      <div style={{ maxWidth: '980px', margin: '48px auto', padding: '24px', textAlign: 'center' }}>
        <div style={{ background: '#fff', borderRadius: '16px', border: '1px solid #E5E7EB', padding: '40px 24px' }}>
          <RefreshCw size={30} className="animate-spin" style={{ color: '#0D9488', marginBottom: '12px' }} />
          <h3 style={{ margin: '0 0 6px', color: '#111827' }}>Loading notifications…</h3>
          <p style={{ margin: 0, fontSize: '13px', color: '#6B7280' }}>Fetching your club and duty updates.</p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: '980px', margin: '0 auto', padding: '24px 20px', fontFamily: 'Arial, sans-serif' }}>
      {/* Top Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '24px' }}>
        <div>
          <h1 style={{ margin: '0 0 4px 0', fontSize: '26px', fontWeight: 700, color: '#111827' }}>Notifications</h1>
          <p style={{ margin: 0, fontSize: '14px', color: '#4B5563' }}>Your club, team and compliance updates</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {unreadCount > 0 && (
            <button 
              type="button"
              className="notif-mark-all-btn"
              onClick={markAllRead}
            >
              <CheckCheck size={15} />
              <span>Mark all as read ({unreadCount})</span>
            </button>
          )}
          <button 
            className="btn btn-outline" 
            onClick={fetchNotifications}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 600, padding: '7px 14px', borderRadius: '8px' }}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Search Input matching Image 8 */}
      <div style={{
        background: '#fff',
        border: '1px solid #E5E7EB',
        borderRadius: '12px',
        padding: '0 14px',
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
        height: '46px',
        marginBottom: '16px',
        boxShadow: '0 1px 2px rgba(0,0,0,0.03)'
      }}>
        <Search size={18} color="#9CA3AF" />
        <input 
          type="text"
          placeholder="Search notifications..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ border: 'none', outline: 'none', width: '100%', fontSize: '14px', background: 'transparent', color: '#111827' }}
        />
      </div>

      {/* Filter Pills matching Image 8 */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '28px' }}>
        <button
          onClick={() => setActiveCategory('all')}
          style={{
            padding: '6px 16px',
            borderRadius: '9999px',
            fontSize: '13px',
            fontWeight: 600,
            cursor: 'pointer',
            border: 'none',
            background: activeCategory === 'all' ? '#0D9488' : '#F3F4F6',
            color: activeCategory === 'all' ? '#fff' : '#4B5563',
            transition: 'all 0.15s'
          }}
        >
          All
        </button>

        <button
          onClick={() => setActiveCategory('unread')}
          style={{
            padding: '6px 16px',
            borderRadius: '9999px',
            fontSize: '13px',
            fontWeight: 600,
            cursor: 'pointer',
            border: 'none',
            background: activeCategory === 'unread' ? '#0D9488' : '#F3F4F6',
            color: activeCategory === 'unread' ? '#fff' : '#4B5563',
            transition: 'all 0.15s'
          }}
        >
          Unread {unreadCount > 0 ? `(${unreadCount})` : ''}
        </button>

        <button
          onClick={() => setActiveCategory('compliance')}
          style={{
            padding: '6px 16px',
            borderRadius: '9999px',
            fontSize: '13px',
            fontWeight: 600,
            cursor: 'pointer',
            border: 'none',
            background: activeCategory === 'compliance' ? '#0D9488' : '#F3F4F6',
            color: activeCategory === 'compliance' ? '#fff' : '#4B5563',
            transition: 'all 0.15s'
          }}
        >
          Compliance
        </button>

        <button
          onClick={() => setActiveCategory('teams')}
          style={{
            padding: '6px 16px',
            borderRadius: '9999px',
            fontSize: '13px',
            fontWeight: 600,
            cursor: 'pointer',
            border: 'none',
            background: activeCategory === 'teams' ? '#0D9488' : '#F3F4F6',
            color: activeCategory === 'teams' ? '#fff' : '#4B5563',
            transition: 'all 0.15s'
          }}
        >
          Teams
        </button>

        <button
          onClick={() => setActiveCategory('duties')}
          style={{
            padding: '6px 16px',
            borderRadius: '9999px',
            fontSize: '13px',
            fontWeight: 600,
            cursor: 'pointer',
            border: 'none',
            background: activeCategory === 'duties' ? '#0D9488' : '#F3F4F6',
            color: activeCategory === 'duties' ? '#fff' : '#4B5563',
            transition: 'all 0.15s'
          }}
        >
          Duties
        </button>

        <button
          onClick={() => setActiveCategory('orders')}
          style={{
            padding: '6px 16px',
            borderRadius: '9999px',
            fontSize: '13px',
            fontWeight: 600,
            cursor: 'pointer',
            border: 'none',
            background: activeCategory === 'orders' ? '#0D9488' : '#F3F4F6',
            color: activeCategory === 'orders' ? '#fff' : '#4B5563',
            transition: 'all 0.15s'
          }}
        >
          Orders
        </button>
      </div>

      {/* Notifications List Grouped */}
      {['Today', 'Yesterday', 'Earlier'].map(groupTitle => {
        const items = groupedNotifications[groupTitle];
        if (!items || items.length === 0) return null;

        return (
          <div key={groupTitle} style={{ marginBottom: '28px' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: '#374151', margin: '0 0 12px 4px' }}>
              {groupTitle}
            </h3>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {items.map((notif, idx) => {
                const isPopping = justToggledId === notif.id;
                return (
                  <div
                    key={notif.id}
                    onClick={() => { if (notif.isUnread) markRead(notif.id); }}
                    className={`notif-card ${notif.isUnread ? 'is-unread' : 'is-read'} ${isPopping ? 'is-popping' : ''}`}
                    style={{ '--stagger-idx': idx }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '16px', flex: 1 }}>
                      {renderIcon(notif)}

                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '4px' }}>
                          <span style={{ fontSize: '15px', fontWeight: 700, color: '#111827' }}>
                            {notif.title}
                          </span>
                          {notif.isUnread && (
                            <span className="notif-unread-pill">
                              <span className="notif-unread-dot" />
                              UNREAD
                            </span>
                          )}
                        </div>

                        <p style={{ margin: '0 0 8px 0', fontSize: '14px', color: '#4B5563', lineHeight: 1.5 }}>
                          {notif.message}
                        </p>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '12px', color: '#9CA3AF' }}>
                            {notif.timeLabel || (notif.createdAt?.toDate ? notif.createdAt.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Recent')}
                          </span>

                          {notif.actionText && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleActionClick(notif);
                              }}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                background: 'transparent',
                                border: 'none',
                                color: '#0D9488',
                                fontSize: '13px',
                                fontWeight: 600,
                                padding: 0,
                                cursor: 'pointer'
                              }}
                            >
                              <span>{notif.actionText}</span>
                              <ArrowRight size={14} />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={(e) => toggleReadStatus(notif, e)}
                            className={`notif-read-btn ${notif.isUnread ? 'is-unread' : 'is-read'} ${isPopping ? 'is-popping' : ''}`}
                            aria-pressed={!notif.isUnread}
                          >
                            {notif.isUnread ? (
                              <>
                                <Check size={13} strokeWidth={2.5} />
                                <span>Mark as read</span>
                              </>
                            ) : (
                              <>
                                <CheckCheck size={13} strokeWidth={2.3} />
                                <span>Read • Mark unread</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      {loading && filtered.length === 0 && (
        <div style={{ background: '#fff', borderRadius: '16px', border: '1px solid #E5E7EB', padding: '44px 24px', textAlign: 'center' }}>
          <RefreshCw size={28} className="animate-spin" style={{ color: '#0D9488', marginBottom: '10px' }} />
          <h4 style={{ margin: '0 0 6px 0', color: '#111827' }}>Loading notifications…</h4>
          <p style={{ margin: 0, fontSize: '13px', color: '#6B7280' }}>Checking your compliance, fixture, and duty updates.</p>
        </div>
      )}

      {filtered.length === 0 && !loading && (
        <div style={{ background: '#fff', borderRadius: '16px', border: '1px solid #E5E7EB', padding: '48px 24px', textAlign: 'center' }}>
          <Bell size={40} color="#D1D5DB" style={{ marginBottom: '12px' }} />
          <h4 style={{ margin: '0 0 6px 0', color: '#111827' }}>No notifications found</h4>
          <p style={{ margin: 0, fontSize: '14px', color: '#6B7280' }}>
            {search ? 'Try clearing your search query.' : 'You have no notifications in this category.'}
          </p>
        </div>
      )}
    </div>
  );
}