import React, { useState, useEffect, useMemo } from 'react';
import { collection, getDocs, doc } from 'firebase/firestore';
import { db } from '../config/firebase';
import { 
  ShieldCheck, 
  FileText, 
  AlertCircle, 
  CheckCircle, 
  Clock, 
  Eye, 
  Download, 
  XCircle, 
  RefreshCw, 
  Plus, 
  Edit2, 
  Trash2, 
  Users, 
  ListChecks, 
  Layers, 
  Calendar,
  ChevronDown,
  ExternalLink 
} from 'lucide-react';
import { useClub } from '../context/ClubContext';
import { complianceService } from '../services/complianceService';
import DataTable from '../components/DataTable';
import Modal from '../components/Modal';
import MultiSelect from '../components/MultiSelect';

const DEFAULT_PRESETS = {
  coach: [
    { name: 'Working With Children Check (WWCC)', type: 'Certificate', mandatory: true, expiryRequired: true, notes: 'Valid card number and photo copy' },
    { name: 'Coaching Accreditation (Level 1/2)', type: 'Certificate', mandatory: true, expiryRequired: false, notes: 'National federation badge or certificate' },
    { name: 'CPR & First Aid Certificate', type: 'Certificate', mandatory: true, expiryRequired: true, notes: 'HLTAID009 or HLTAID011' },
    { name: 'Code of Conduct Agreement', type: 'Policy Agreement', mandatory: true, expiryRequired: false, notes: 'Signed policy acknowledgment' },
  ],
  volunteer: [
    { name: 'Working With Children Check (WWCC)', type: 'Certificate', mandatory: true, expiryRequired: true, notes: 'Verified card' },
    { name: 'National Police Clearance', type: 'Certificate', mandatory: true, expiryRequired: true, notes: 'Issued within past 12 months' },
    { name: 'Child Safeguarding Declaration', type: 'Policy Agreement', mandatory: true, expiryRequired: false, notes: 'Signed safeguarding statement' },
  ],
  player: [
    { name: 'Player Medical Clearance', type: 'Medical', mandatory: true, expiryRequired: true, notes: 'Signed by registered practitioner' },
    { name: 'Concussion Protocol Sign-off', type: 'Policy Agreement', mandatory: true, expiryRequired: false, notes: 'Player & parent acknowledgment' },
    { name: 'Emergency Contact & Consent', type: 'ID', mandatory: true, expiryRequired: false, notes: 'Verified parent/guardian info' },
  ]
};

const emptyFormState = {
  title: '',
  description: '',
  type: 'Certificate',
  expiryRequired: true,
  targetType: 'all', // 'all', 'specific', or 'individuals'
  targetTeamIds: [],
  targetGroupIds: [],
  targetUserIds: [],
  targetRoles: ['Coach', 'Manager', 'Volunteer'],
  requirements: [
    { name: 'Working With Children Check (WWCC)', type: 'Certificate', mandatory: true, expiryRequired: true, notes: 'Upload current card with photo' },
    { name: 'CPR & First Aid Certificate', type: 'Certificate', mandatory: true, expiryRequired: true, notes: 'HLTAID009 or HLTAID011' }
  ]
};

const Compliance = () => {
  const { selectedClubId } = useClub();
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('pending');
  
  // Review document modal
  const [showModal, setShowModal] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState(null);
  
  // Compliance data
  const [complianceData, setComplianceData] = useState([]);
  const [complianceForms, setComplianceForms] = useState([]);
  const [teams, setTeams] = useState([]);
  const [groups, setGroups] = useState([]);
  const [members, setMembers] = useState([]);
  const [individualSearch, setIndividualSearch] = useState('');
  const [lastCheckAt, setLastCheckAt] = useState(null);
  const [isUpdating, setIsUpdating] = useState(false);
  
  // Form Create / Edit Modal
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingFormId, setEditingFormId] = useState(null); // null for new, id for editing
  const [formState, setFormState] = useState(emptyFormState);

  // Form View Modal
  const [viewingForm, setViewingForm] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [exportDropdownOpen, setExportDropdownOpen] = useState(false);
  const [filterExpiringSoon, setFilterExpiringSoon] = useState(false);

  // Computed record stats (representing records, not people)
  const recordStats = useMemo(() => {
    let current = 0;
    let awaiting = 0;
    let needsAction = 0;
    let expiringSoon = 0;

    complianceData.forEach(d => {
      const status = complianceService.calculateStatus(d, d);
      if (status === 'Current') current++;
      else if (status === 'Pending review') awaiting++;
      else if (status === 'Expiring soon') { expiringSoon++; current++; }
      else needsAction++;
    });

    return {
      current,
      awaiting,
      needsAction,
      expiringSoon
    };
  }, [complianceData]);

  useEffect(() => {
    if (selectedClubId) {
      loadCompliance();
      loadClubEntities();
    }
  }, [selectedClubId]);

  const safeFormatDate = (val, fallback = '—') => {
    if (!val) return fallback;
    try {
      if (typeof val?.toDate === 'function') {
        return val.toDate().toLocaleDateString();
      }
      const d = new Date(val);
      return !isNaN(d.getTime()) ? d.toLocaleDateString() : String(val);
    } catch {
      return fallback;
    }
  };

  const loadClubEntities = async () => {
    if (!selectedClubId) return;
    try {
      const [tSnap, gSnap, mSnap] = await Promise.all([
        getDocs(collection(db, 'clubs', selectedClubId, 'teams')),
        getDocs(collection(db, 'clubs', selectedClubId, 'groups')),
        getDocs(collection(db, 'clubs', selectedClubId, 'members')),
      ]);
      const loadedTeams = tSnap.docs.map(d => ({ id: d.id, name: d.data().name || d.id, memberIds: d.data().memberIds || [] }));
      setTeams(loadedTeams);
      setGroups(gSnap.docs.map(d => ({ id: d.id, name: d.data().groupName || d.data().name || d.id })));
      setMembers(mSnap.docs.map(d => {
        const data = d.data();
        const name = data.displayName || data.name || data.fullName || [data.firstName, data.lastName].filter(Boolean).join(' ') || data.email || d.id;
        const rolesArr = Array.isArray(data.roles) && data.roles.length > 0 ? data.roles : (data.role ? [data.role] : ['Member']);
        const shortRoleLabel = rolesArr.length > 3
          ? `${rolesArr.slice(0, 3).join(', ')} +${rolesArr.length - 3}`
          : rolesArr.join(', ');
        const memberTeamIds = new Set(Array.isArray(data.teamIds) ? data.teamIds : (data.teamId ? [data.teamId] : []));
        loadedTeams.forEach(t => {
          if (Array.isArray(t.memberIds) && (t.memberIds.includes(d.id) || (data.uid && t.memberIds.includes(data.uid)))) {
            memberTeamIds.add(t.id);
          }
        });
        const teamNames = loadedTeams.filter(t => memberTeamIds.has(t.id)).map(t => t.name);
        return {
          id: d.id,
          uid: data.uid || data.userId || d.id,
          name,
          email: data.email || '',
          roleLabel: shortRoleLabel,
          fullRoleLabel: rolesArr.join(', '),
          teamLabel: teamNames.length > 0 ? teamNames.join(', ') : 'No team',
        };
      }));
    } catch (err) {
      console.warn('Error loading club entities:', err);
    }
  };

  const loadCompliance = async () => {
    if (!selectedClubId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await complianceService.getStaffCompliance(selectedClubId);
      setComplianceData(data || []);
      const forms = await complianceService.getComplianceForms(selectedClubId);
      setComplianceForms(forms || []);
      setLastCheckAt(new Date());
    } catch (error) {
      console.error('Error loading compliance:', error);
    } finally {
      setLoading(false);
    }
  };

  const filteredData = React.useMemo(() => {
    let list = complianceData;
    if (filterExpiringSoon) {
      return list.filter(item => complianceService.calculateStatus(item, item) === 'Expiring soon');
    }
    if (activeTab === 'pending') {
      return list.filter(item => complianceService.calculateStatus(item, item) === 'Pending review');
    }
    if (activeTab === 'approved') {
      return list.filter(item => {
        const calc = complianceService.calculateStatus(item, item);
        return calc === 'Current' || calc === 'Expiring soon';
      });
    }
    if (activeTab === 'expired' || activeTab === 'expired_missing') {
      return list.filter(item => {
        const calc = complianceService.calculateStatus(item, item);
        return calc === 'Expired' || calc === 'Missing' || calc === 'Rejected';
      });
    }
    return list;
  }, [complianceData, activeTab, filterExpiringSoon]);

  // Keep review drawer strictly in sync with the active tab/filter list
  const activeDoc = React.useMemo(() => {
    if (filteredData.length === 0) return null;
    if (selectedDoc) {
      const match = filteredData.find(d => d.id === selectedDoc.id);
      if (match) return match;
    }
    return filteredData[0];
  }, [filteredData, selectedDoc]);

  useEffect(() => {
    if (selectedDoc && !filteredData.some(d => d.id === selectedDoc.id)) {
      setSelectedDoc(filteredData[0] || null);
    }
  }, [filteredData, selectedDoc]);

  const handleExportCSV = () => {
    const listToExport = complianceData;
    const headers = ['Member', 'Role', 'Team', 'Requirement', 'Submitted', 'Expiry', 'Status'];
    const rows = listToExport.map(r => [
      r.name || '',
      r.role || '',
      r.teamName || '',
      r.document || r.requirement || '',
      r.submitted || safeFormatDate(r.submittedAt, ''),
      r.expiry || '',
      r.status || ''
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.map(val => `"${val}"`).join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `compliance_report_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setExportDropdownOpen(false);
  };

  const handleStatusChange = async (id, newStatus, notes = '') => {
    setIsUpdating(true);
    try {
      if (id && !id.startsWith('sample-')) {
        const targetDoc = complianceData.find(d => d.id === id) || activeDoc || {};
        await complianceService.updateComplianceStatus(selectedClubId, id, newStatus, notes, targetDoc);
      }
      setShowModal(false);
      setRejectionReason('');
      await loadCompliance();
    } catch (error) {
      console.error('Error updating status:', error);
    } finally {
      setIsUpdating(false);
    }
  };

  // Open Form Create Modal
  const openCreateForm = () => {
    setEditingFormId(null);
    setFormState({
      ...emptyFormState,
      requirements: [
        { name: 'Working With Children Check (WWCC)', type: 'Certificate', mandatory: true, expiryRequired: true, notes: 'Upload current card with photo' },
        { name: 'CPR & First Aid Certificate', type: 'Certificate', mandatory: true, expiryRequired: true, notes: 'HLTAID009 or HLTAID011' }
      ]
    });
    setShowFormModal(true);
  };

  // Open Form Edit Modal
  const openEditForm = (form) => {
    setEditingFormId(form.id);
    const existingRequirements = (form.requirements && form.requirements.length > 0)
      ? form.requirements
      : [
          { 
            name: form.title || 'Required Document', 
            type: form.type || 'Certificate', 
            mandatory: true, 
            expiryRequired: !!form.expiryRequired, 
            notes: 'Verification required' 
          }
        ];

    setFormState({
      title: form.title || '',
      description: form.description || '',
      type: form.type || 'Certificate',
      expiryRequired: form.expiryRequired !== undefined ? form.expiryRequired : true,
      targetType: form.targetType || (form.targetUserIds?.length ? 'individuals' : form.targetTeamIds?.length || form.targetGroupIds?.length ? 'specific' : 'all'),
      targetTeamIds: form.targetTeamIds || [],
      targetGroupIds: form.targetGroupIds || [],
      targetUserIds: form.targetUserIds || [],
      targetRoles: form.targetRoles || ['Coach', 'Manager', 'Volunteer'],
      requirements: existingRequirements
    });
    setViewingForm(null);
    setShowFormModal(true);
  };

  // Open Form View Modal
  const openViewForm = (form) => {
    setViewingForm(form);
  };

  // Delete Form
  const handleDeleteForm = async (form) => {
    if (!window.confirm(`Are you sure you want to delete the compliance form "${form.title}"?`)) return;
    setIsUpdating(true);
    try {
      await complianceService.deleteComplianceForm(selectedClubId, form.id);
      if (viewingForm?.id === form.id) setViewingForm(null);
      loadCompliance();
    } catch (err) {
      alert('Error deleting form: ' + err.message);
    } finally {
      setIsUpdating(false);
    }
  };

  // Save (Create or Update) Form
  const handleSaveForm = async () => {
    if (!formState.title.trim()) return alert('Form title is required');
    if (!formState.requirements || formState.requirements.length === 0) {
      return alert('Please include at least one requirement in the compliance list.');
    }
    for (const r of formState.requirements) {
      if (!r.name?.trim()) return alert('All requirement items in the spreadsheet must have a title.');
    }

    if (formState.targetType === 'individuals' && (!formState.targetUserIds || formState.targetUserIds.length === 0)) {
      return alert('Please select at least one individual for this compliance form.');
    }
    setIsUpdating(true);
    try {
      const payload = {
        title: formState.title.trim(),
        description: formState.description || '',
        type: formState.type || 'Certificate',
        expiryRequired: !!formState.expiryRequired,
        targetType: formState.targetType,
        targetTeamIds: formState.targetType === 'specific' ? formState.targetTeamIds : [],
        targetGroupIds: formState.targetType === 'specific' ? formState.targetGroupIds : [],
        targetUserIds: formState.targetType === 'individuals' ? (formState.targetUserIds || []) : [],
        targetRoles: formState.targetRoles || [],
        requirements: formState.requirements,
      };

      if (editingFormId) {
        await complianceService.updateComplianceForm(selectedClubId, editingFormId, payload);
        alert('Compliance form updated successfully!');
      } else {
        await complianceService.createComplianceForm(selectedClubId, payload);
        alert('Compliance form created successfully!');
      }

      setShowFormModal(false);
      setEditingFormId(null);
      setActiveTab('forms');
      await loadCompliance();
    } catch (err) {
      alert('Error saving form: ' + err.message);
    } finally {
      setIsUpdating(false);
    }
  };

  // Spreadsheet Row Handlers
  const addRequirementRow = () => {
    setFormState(prev => ({
      ...prev,
      requirements: [
        ...prev.requirements,
        { name: '', type: 'Certificate', mandatory: true, expiryRequired: true, notes: '' }
      ]
    }));
  };

  const updateRequirementRow = (index, field, value) => {
    setFormState(prev => {
      const updated = [...prev.requirements];
      updated[index] = { ...updated[index], [field]: value };
      return { ...prev, requirements: updated };
    });
  };

  const removeRequirementRow = (index) => {
    setFormState(prev => ({
      ...prev,
      requirements: prev.requirements.filter((_, i) => i !== index)
    }));
  };

  const applyPresetPack = (packKey) => {
    const pack = DEFAULT_PRESETS[packKey];
    if (!pack) return;
    setFormState(prev => ({
      ...prev,
      requirements: [...prev.requirements, ...pack.map(p => ({ ...p }))]
    }));
  };

  // Helper to format linked targets
  const renderLinkedSummary = (row) => {
    if (row.targetType === 'individuals' && (row.targetUserIds || []).length > 0) {
      const names = (row.targetUserIds || []).map(id => members.find(m => m.id === id || m.uid === id)?.name || 'Member');
      return (
        <div className="flex gap-xs" style={{ flexWrap: 'wrap', maxWidth: '240px' }}>
          {names.slice(0, 2).map((name, i) => (
            <span key={i} className="badge badge-warning" style={{ fontSize: '10px', padding: '2px 6px' }}>{name}</span>
          ))}
          {names.length > 2 && (
            <span className="badge badge-default" style={{ fontSize: '10px', padding: '2px 6px' }}>+{names.length - 2} more</span>
          )}
        </div>
      );
    }
    if (row.targetType === 'all' || (!row.targetTeamIds?.length && !row.targetGroupIds?.length)) {
      return <span className="badge badge-success" style={{ fontSize: '11px' }}>Entire Club</span>;
    }
    const teamNames = (row.targetTeamIds || []).map(id => teams.find(t => t.id === id)?.name || 'Team').filter(Boolean);
    const groupNames = (row.targetGroupIds || []).map(id => groups.find(g => g.id === id)?.name || 'Group').filter(Boolean);
    const all = [...teamNames, ...groupNames];
    
    if (all.length === 0) return <span className="text-muted text-xs">Club-wide</span>;
    return (
      <div className="flex gap-xs" style={{ flexWrap: 'wrap', maxWidth: '240px' }}>
        {all.slice(0, 2).map((name, i) => (
          <span key={i} className="badge badge-info" style={{ fontSize: '10px', padding: '2px 6px' }}>{name}</span>
        ))}
        {all.length > 2 && (
          <span className="badge badge-default" style={{ fontSize: '10px', padding: '2px 6px' }}>+{all.length - 2} more</span>
        )}
      </div>
    );
  };

  // Table Columns
  const columns = [
    { 
      header: 'Staff Member', 
      accessor: 'name',
      render: (val, row) => (
        <div className="flex-center gap-md">
          <div className="user-avatar" style={{ width: '32px', height: '32px', fontSize: '12px' }}>
            {val ? val.charAt(0) : '?'}
          </div>
          <div>
            <div style={{ fontWeight: 600 }}>{val}</div>
            <div className="text-muted text-sm">{row.role}</div>
          </div>
        </div>
      )
    },
    { 
      header: 'Document Type', 
      accessor: 'document',
      render: (val, row) => (
        <div>
          <div style={{ fontWeight: 500 }}>{val}</div>
          <div className="badge badge-info mt-sm" style={{ fontSize: '10px', padding: '2px 6px' }}>{row.type}</div>
        </div>
      )
    },
    { 
      header: 'Source Form', 
      accessor: 'formTitle',
      render: (val) => val
        ? <span className="badge badge-default" style={{ fontSize: '10px', padding: '2px 6px' }}>{val}</span>
        : <span className="text-muted text-xs">—</span>
    },
    { 
      header: 'Status', 
      accessor: 'status',
      render: (val) => {
        const variants = {
          'Approved': 'badge-success',
          'Pending': 'badge-warning',
          'Expired': 'badge-danger',
          'Rejected': 'badge-danger'
        };
        return <span className={`badge ${variants[val] || 'badge-default'}`}>{val}</span>;
      }
    },
    { header: 'Submitted', accessor: 'submittedAt', render: (val) => safeFormatDate(val, 'N/A') },
    { 
      header: 'Expiry Date', 
      accessor: 'expiry',
      render: (val, row) => (
        <span className={row.status === 'Expired' ? 'text-danger font-bold' : ''}>
          {val || 'N/A'}
        </span>
      )
    }
  ];

  const formColumns = [
    { 
      header: 'Form Title', 
      accessor: 'title', 
      render: (val, row) => (
        <div>
          <div style={{ fontWeight: 600 }}>{val}</div>
          {row.description && <div className="text-xs text-muted" style={{ maxWidth: '280px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{row.description}</div>}
        </div>
      ) 
    },
    { 
      header: 'Linked To', 
      accessor: 'targetType', 
      render: (_, row) => renderLinkedSummary(row) 
    },
    { 
      header: 'Checklist / Requirements', 
      accessor: 'requirements', 
      render: (val) => {
        const count = val?.length || 1;
        return (
          <span className="badge badge-default" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <ListChecks size={12} /> {count} {count === 1 ? 'item' : 'items'}
          </span>
        );
      } 
    },
    { header: 'Primary Doc', accessor: 'type', render: (val) => <span className="badge badge-info">{val}</span> },
    { header: 'Requires Expiry', accessor: 'expiryRequired', render: (val) => val ? 'Yes' : 'No' },
    { header: 'Created', accessor: 'createdAt', render: (val) => safeFormatDate(val, '—') },
  ];

  const actions = [
    { 
      label: 'Review', 
      icon: <Eye size={16} />, 
      onClick: (row) => { setSelectedDoc(row); setShowModal(true); } 
    },
    { 
      label: 'Approve', 
      icon: <CheckCircle size={16} />, 
      onClick: (row) => handleStatusChange(row.id, 'Approved'),
      hidden: (row) => row.status !== 'Pending'
    }
  ];

  const formActions = [
    {
      label: 'View Details',
      icon: <Eye size={16} />,
      onClick: (row) => openViewForm(row)
    },
    {
      label: 'Edit Form',
      icon: <Edit2 size={16} />,
      onClick: (row) => openEditForm(row)
    },
    {
      label: 'Delete Form',
      icon: <Trash2 size={16} />,
      variant: 'danger',
      onClick: (row) => handleDeleteForm(row)
    }
  ];

  return (
    <div className="dashboard-container">
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px', marginBottom: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <h1 style={{ margin: 0, fontSize: '24px', fontWeight: 700, color: '#111827' }}>Compliance & Safety</h1>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', position: 'relative' }}>
          {/* Export Report Dropdown */}
          <div style={{ position: 'relative' }}>
            <button 
              className="btn btn-outline" 
              onClick={() => setExportDropdownOpen(!exportDropdownOpen)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '14px', fontWeight: 500 }}
            >
              <span>Export Report</span>
              <ChevronDown size={14} />
            </button>
            {exportDropdownOpen && (
              <div style={{
                position: 'absolute',
                top: '100%',
                right: 0,
                marginTop: '6px',
                background: '#fff',
                border: '1px solid #E5E7EB',
                borderRadius: '8px',
                boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
                padding: '6px',
                zIndex: 30,
                minWidth: '130px',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px'
              }}>
                <button 
                  onClick={() => { window.print(); setExportDropdownOpen(false); }}
                  style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 12px', border: 'none', background: 'transparent', textAlign: 'left', cursor: 'pointer', borderRadius: '6px', fontSize: '13px', fontWeight: 600, color: '#DC2626' }}
                  onMouseEnter={e => e.currentTarget.style.background = '#FEE2E2'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                >
                  <span style={{ background: '#EF4444', color: '#fff', padding: '2px 5px', borderRadius: '4px', fontSize: '10px', fontWeight: 700 }}>PDF</span>
                  <span>Print / PDF</span>
                </button>
                <button 
                  onClick={handleExportCSV}
                  style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 12px', border: 'none', background: 'transparent', textAlign: 'left', cursor: 'pointer', borderRadius: '6px', fontSize: '13px', fontWeight: 600, color: '#0D9488' }}
                  onMouseEnter={e => e.currentTarget.style.background = '#CCFBF1'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                >
                  <span style={{ background: '#0D9488', color: '#fff', padding: '2px 5px', borderRadius: '4px', fontSize: '10px', fontWeight: 700 }}>CSV</span>
                  <span>Export CSV</span>
                </button>
              </div>
            )}
          </div>

          <button className="btn btn-primary" onClick={openCreateForm} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: '#0D9488' }}>
            <Plus size={16} />
            <span>Create Form</span>
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        <div style={{ background: '#fff', borderRadius: '16px', border: '1px solid #E5E7EB', padding: '20px 24px', boxShadow: '0 1px 3px rgba(0,0,0,0.03)' }}>
          <div style={{ fontSize: '14px', fontWeight: 500, color: '#4B5563', marginBottom: '8px' }}>Current requirements</div>
          <div style={{ fontSize: '36px', fontWeight: 700, color: '#111827' }}>{recordStats.current}</div>
        </div>

        <div style={{ background: '#fff', borderRadius: '16px', border: '1px solid #E5E7EB', padding: '20px 24px', boxShadow: '0 1px 3px rgba(0,0,0,0.03)' }}>
          <div style={{ fontSize: '14px', fontWeight: 500, color: '#4B5563', marginBottom: '8px' }}>Awaiting review</div>
          <div style={{ fontSize: '36px', fontWeight: 700, color: '#111827' }}>{recordStats.awaiting}</div>
        </div>

        <div style={{ background: '#fff', borderRadius: '16px', border: '1px solid #E5E7EB', padding: '20px 24px', boxShadow: '0 1px 3px rgba(0,0,0,0.03)' }}>
          <div style={{ fontSize: '14px', fontWeight: 500, color: '#4B5563', marginBottom: '8px' }}>Needs action</div>
          <div style={{ fontSize: '36px', fontWeight: 700, color: '#111827', marginBottom: '4px' }}>{recordStats.needsAction}</div>
          <div style={{ fontSize: '12px', color: '#9CA3AF' }}>Expired, missing or rejected</div>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #E5E7EB', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ display: 'flex', gap: '24px' }}>
          <button 
            onClick={() => { setActiveTab('pending'); setFilterExpiringSoon(false); }}
            style={{ 
              background: 'transparent', 
              border: 'none', 
              padding: '12px 0', 
              fontSize: '15px', 
              fontWeight: 600, 
              color: activeTab === 'pending' && !filterExpiringSoon ? '#0D9488' : '#6B7280', 
              borderBottom: activeTab === 'pending' && !filterExpiringSoon ? '2px solid #0D9488' : '2px solid transparent', 
              cursor: 'pointer' 
            }}
          >
            Pending Approval
          </button>
          <button 
            onClick={() => { setActiveTab('approved'); setFilterExpiringSoon(false); }}
            style={{ 
              background: 'transparent', 
              border: 'none', 
              padding: '12px 0', 
              fontSize: '15px', 
              fontWeight: 600, 
              color: activeTab === 'approved' && !filterExpiringSoon ? '#0D9488' : '#6B7280', 
              borderBottom: activeTab === 'approved' && !filterExpiringSoon ? '2px solid #0D9488' : '2px solid transparent', 
              cursor: 'pointer' 
            }}
          >
            Approved
          </button>
          <button 
            onClick={() => { setActiveTab('expired'); setFilterExpiringSoon(false); }}
            style={{ 
              background: 'transparent', 
              border: 'none', 
              padding: '12px 0', 
              fontSize: '15px', 
              fontWeight: 600, 
              color: activeTab === 'expired' && !filterExpiringSoon ? '#0D9488' : '#6B7280', 
              borderBottom: activeTab === 'expired' && !filterExpiringSoon ? '2px solid #0D9488' : '2px solid transparent', 
              cursor: 'pointer' 
            }}
          >
            Expired / Missing
          </button>
          <button 
            onClick={() => { setActiveTab('forms'); setFilterExpiringSoon(false); }}
            style={{ 
              background: 'transparent', 
              border: 'none', 
              padding: '12px 0', 
              fontSize: '15px', 
              fontWeight: 600, 
              color: activeTab === 'forms' ? '#0D9488' : '#6B7280', 
              borderBottom: activeTab === 'forms' ? '2px solid #0D9488' : '2px solid transparent', 
              cursor: 'pointer' 
            }}
          >
            Custom Forms
          </button>
        </div>

        {/* Expiring soon dropdown filter */}
        <button 
          onClick={() => setFilterExpiringSoon(!filterExpiringSoon)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            background: filterExpiringSoon ? '#FEF3C7' : '#FFFBEB',
            color: '#B45309',
            border: '1px solid #FCD34D',
            padding: '6px 14px',
            borderRadius: '8px',
            fontSize: '13px',
            fontWeight: 600,
            cursor: 'pointer',
            marginBottom: '8px'
          }}
        >
          <span>Expiring soon {recordStats.expiringSoon}</span>
          <ChevronDown size={14} />
        </button>
      </div>

      {activeTab === 'forms' ? (
        <DataTable 
          title="Custom Compliance Forms"
          columns={formColumns}
          data={complianceForms}
          actions={formActions}
          onRowClick={(row) => openViewForm(row)}
          loading={loading}
          emptyMessage="No custom compliance forms created yet. Click 'Create Form' to build one."
        />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.8fr) minmax(280px, 0.9fr)', gap: '20px', alignItems: 'start' }}>
          {/* Records Table */}
          <div style={{ background: '#fff', borderRadius: '16px', border: '1px solid #E5E7EB', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.03)' }}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '14px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #E5E7EB', background: '#F9FAFB' }}>
                    <th style={{ padding: '14px 18px', fontWeight: 600, color: '#374151' }}>Member</th>
                    <th style={{ padding: '14px 18px', fontWeight: 600, color: '#374151' }}>Role / Team</th>
                    <th style={{ padding: '14px 18px', fontWeight: 600, color: '#374151' }}>Requirement</th>
                    <th style={{ padding: '14px 18px', fontWeight: 600, color: '#374151' }}>Submitted</th>
                    <th style={{ padding: '14px 18px', fontWeight: 600, color: '#374151' }}>Expiry</th>
                    <th style={{ padding: '14px 18px', fontWeight: 600, color: '#374151' }}>Status</th>
                    <th style={{ padding: '14px 18px', fontWeight: 600, color: '#374151' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredData.map((row, idx) => {
                    const isSelected = activeDoc?.id === row.id;
                    return (
                      <tr 
                        key={row.id || idx}
                        onClick={() => setSelectedDoc(row)}
                        style={{ 
                          borderBottom: '1px solid #F3F4F6',
                          background: isSelected ? '#F0FDFA' : '#fff',
                          cursor: 'pointer',
                          transition: 'background 0.15s'
                        }}
                      >
                        <td style={{ padding: '14px 18px', fontWeight: 600, color: '#111827' }}>
                          {row.name}
                        </td>
                        <td style={{ padding: '14px 18px', color: '#4B5563' }}>
                          {row.role} {row.teamName ? `• ${row.teamName}` : ''}
                        </td>
                        <td style={{ padding: '14px 18px', color: '#111827' }}>
                          {row.document || row.requirement}
                        </td>
                        <td style={{ padding: '14px 18px', color: '#4B5563' }}>
                          {row.submitted || safeFormatDate(row.submittedAt, '—')}
                        </td>
                        <td style={{ padding: '14px 18px', color: '#4B5563' }}>
                          {row.expiry || '30 Jun 2027'}
                        </td>
                        <td style={{ padding: '14px 18px' }}>
                          {(() => {
                            const calcStatus = complianceService.calculateStatus(row, row);
                            const displayStatus = calcStatus === 'Current' ? 'Approved' : calcStatus;
                            const isGreen = calcStatus === 'Current';
                            const isRed = ['Expired', 'Rejected', 'Missing'].includes(calcStatus);
                            return (
                              <span style={{
                                display: 'inline-block',
                                padding: '4px 10px',
                                borderRadius: '9999px',
                                fontSize: '12px',
                                fontWeight: 500,
                                background: isGreen ? '#DCFCE7' : isRed ? '#FEE2E2' : '#FEF3C7',
                                color: isGreen ? '#166534' : isRed ? '#991B1B' : '#92400E'
                              }}>
                                {displayStatus}
                              </span>
                            );
                          })()}
                        </td>
                        <td style={{ padding: '14px 18px' }}>
                          <button 
                            className="btn btn-outline btn-sm"
                            onClick={(e) => { e.stopPropagation(); setSelectedDoc(row); }}
                            style={{ padding: '4px 12px', fontSize: '13px', borderColor: '#D1D5DB' }}
                          >
                            Review
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right Side Review Drawer (Image 7) */}
          <div style={{ background: '#fff', borderRadius: '16px', border: '1px solid #E5E7EB', padding: '24px', boxShadow: '0 1px 3px rgba(0,0,0,0.03)' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 700, margin: '0 0 16px 0', color: '#111827' }}>Review submission</h3>
            
            {activeDoc ? (
              <>
                <div style={{ marginBottom: '16px' }}>
                  <div style={{ fontSize: '15px', fontWeight: 600, color: '#111827', marginBottom: '2px' }}>
                    {activeDoc.name || activeDoc.memberName || 'Member'}
                  </div>
                  <div style={{ fontSize: '14px', color: '#374151', marginBottom: '2px' }}>
                    {activeDoc.document || activeDoc.requirement || 'Requirement'}
                  </div>
                  <div style={{ fontSize: '13px', color: '#6B7280' }}>
                    Expiry: {activeDoc.expiry || activeDoc.expiryDate || 'No expiry'}
                  </div>
                </div>

                {/* PDF Box */}
                <div style={{
                  background: '#F9FAFB',
                  border: '1px solid #E5E7EB',
                  borderRadius: '12px',
                  padding: '24px 16px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '20px'
                }}>
                  <div style={{
                    position: 'relative',
                    width: '56px',
                    height: '68px',
                    background: '#fff',
                    border: '1px solid #E5E7EB',
                    borderRadius: '6px',
                    boxShadow: '0 2px 4px rgba(0,0,0,0.05)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: '12px'
                  }}>
                    <span style={{
                      position: 'absolute',
                      top: '-6px',
                      left: '6px',
                      background: '#EF4444',
                      color: '#fff',
                      fontSize: '9px',
                      fontWeight: 700,
                      padding: '1px 4px',
                      borderRadius: '3px'
                    }}>PDF</span>
                    <FileText size={28} color="#DC2626" />
                  </div>
                  {activeDoc.fileUrl ? (
                    <a 
                      href={activeDoc.fileUrl} 
                      target="_blank" 
                      rel="noreferrer"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        color: '#0D9488',
                        fontSize: '13px',
                        fontWeight: 600,
                        textDecoration: 'none'
                      }}
                    >
                      <ExternalLink size={14} />
                      <span>View uploaded file</span>
                    </a>
                  ) : (
                    <span style={{ fontSize: '12px', color: '#94A3B8' }}>No file attached</span>
                  )}
                </div>

                {/* Action Buttons */}
                <div style={{ display: 'flex', gap: '12px', marginBottom: '16px' }}>
                  <button 
                    className="btn btn-primary"
                    style={{ flex: 1, background: '#0D9488', justifyContent: 'center', height: '42px', fontWeight: 600 }}
                    onClick={() => handleStatusChange(activeDoc.id, 'Approved')}
                    disabled={isUpdating}
                  >
                    Approve
                  </button>
                  <button 
                    className="btn btn-outline"
                    style={{ flex: 1, borderColor: '#EF4444', color: '#EF4444', justifyContent: 'center', height: '42px', fontWeight: 600 }}
                    onClick={() => handleStatusChange(activeDoc.id, 'Rejected', rejectionReason)}
                    disabled={isUpdating}
                  >
                    Reject
                  </button>
                </div>

                {/* Rejection reason textarea */}
                <div style={{ marginBottom: '16px' }}>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#111827', marginBottom: '6px' }}>
                    Rejection reason
                  </label>
                  <textarea 
                    className="form-control"
                    placeholder="Reason shown to member..."
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    rows={2}
                    style={{ resize: 'vertical', fontSize: '13px' }}
                  />
                </div>

                <div style={{ fontSize: '12px', color: '#6B7280', textAlign: 'center' }}>
                  Submission alert • In-app + email sent to reviewers
                </div>
              </>
            ) : (
              <div style={{ textAlign: 'center', padding: '36px 16px', color: '#64748B', fontSize: '13px' }}>
                Select a submission from the list to review evidence and approve or reject.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Footer */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '28px', paddingTop: '16px', borderTop: '1px solid #E5E7EB', fontSize: '13px', color: '#6B7280' }}>
        <a href="#audit-history" style={{ color: '#0D9488', textDecoration: 'none', fontWeight: 500 }}>
          View audit history
        </a>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#10B981', display: 'inline-block' }} />
            Last expiry check: {lastCheckAt
              ? lastCheckAt.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
              : 'Checking…'}
          </span>
          <button
            type="button"
            onClick={loadCompliance}
            style={{ background: 'none', border: '1px solid #CBD5E1', borderRadius: '6px', padding: '3px 10px', fontSize: '12px', fontWeight: 600, color: '#0D9488', cursor: 'pointer' }}
          >
            Run check now
          </button>
        </div>
      </div>

      {/* Document Review Modal */}
      <Modal 
        title="Document Review" 
        open={showModal}
        onClose={() => setShowModal(false)}
      >
        {selectedDoc && (
          <div className="document-review">
            <div className="detail-card mb-md">
              <h5>Staff Details</h5>
              <p><strong>Name:</strong> {selectedDoc.name}</p>
              <p><strong>Role:</strong> {selectedDoc.role}</p>
            </div>
            <div className="detail-card mb-md">
              <h5>Document Information</h5>
              <p><strong>Title:</strong> {selectedDoc.document}</p>
              <p><strong>Type:</strong> {selectedDoc.type}</p>
              <p><strong>Expiry:</strong> {selectedDoc.expiry || 'N/A'}</p>
            </div>
            
            <div className="image-upload-zone" style={{ height: '200px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {selectedDoc.fileUrl ? (
                <img src={selectedDoc.fileUrl} alt="Preview" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
              ) : (
                <div className="text-center">
                  <FileText size={48} className="text-muted mb-sm" />
                  <p className="text-sm">No Preview Available</p>
                </div>
              )}
            </div>

            <div className="form-group mt-md">
              <label>Review Notes (Optional)</label>
              <textarea id="reviewNotes" className="form-control" placeholder="Add any feedback for the staff member..."></textarea>
            </div>

            <div className="form-actions">
              <button className="btn btn-outline" onClick={() => setShowModal(false)}>Cancel</button>
              <button 
                className="btn btn-danger" 
                disabled={isUpdating}
                onClick={() => handleStatusChange(selectedDoc.id, 'Rejected', document.getElementById('reviewNotes').value)}
              >
                Reject
              </button>
              <button 
                className="btn btn-primary" 
                disabled={isUpdating}
                onClick={() => handleStatusChange(selectedDoc.id, 'Approved', document.getElementById('reviewNotes').value)}
              >
                {isUpdating ? 'Updating...' : 'Approve Document'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Form Details / View Modal */}
      <Modal 
        title="Compliance Form Details"
        open={!!viewingForm}
        onClose={() => setViewingForm(null)}
        extraWide={true}
      >
        {viewingForm && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px', borderBottom: '1px solid var(--border)', paddingBottom: '16px' }}>
              <div>
                <h3 style={{ fontSize: '20px', margin: '0 0 6px 0' }}>{viewingForm.title}</h3>
                <p className="text-muted" style={{ margin: 0 }}>{viewingForm.description || 'Club-wide compliance requirement package'}</p>
              </div>
              <div className="flex gap-sm">
                <span className="badge badge-info">{viewingForm.type || 'Certificate'}</span>
                {viewingForm.expiryRequired && <span className="badge badge-warning">Requires Expiry</span>}
              </div>
            </div>

            {/* Target Scope */}
            <div className="card mb-md" style={{ background: 'var(--bg)', padding: '16px' }}>
              <h5 style={{ margin: '0 0 10px 0', fontSize: '13px', textTransform: 'uppercase', color: 'var(--text-secondary)' }}>
                Target Assignment / Scope
              </h5>
              <div className="flex gap-md" style={{ flexWrap: 'wrap' }}>
                <div>
                  <strong style={{ fontSize: '13px' }}>Target Scope: </strong>
                  {viewingForm.targetType === 'individuals' ? (
                    <span className="badge badge-warning">Individuals ({(viewingForm.targetUserIds || []).length})</span>
                  ) : viewingForm.targetType === 'all' || (!viewingForm.targetTeamIds?.length && !viewingForm.targetGroupIds?.length) ? (
                    <span className="badge badge-success">Entire Club</span>
                  ) : (
                    <span className="badge badge-info">Specific Teams &amp; Groups</span>
                  )}
                </div>
                {viewingForm.targetType === 'individuals' && viewingForm.targetUserIds?.length > 0 && (
                  <div>
                    <strong style={{ fontSize: '13px' }}>Individuals: </strong>
                    {viewingForm.targetUserIds.map(id => {
                      const person = members.find(m => m.id === id || m.uid === id);
                      return (
                        <span key={id} className="badge badge-default" style={{ marginRight: '4px' }}>
                          {person ? `${person.name} (${person.roleLabel})` : id}
                        </span>
                      );
                    })}
                  </div>
                )}
                {viewingForm.targetTeamIds?.length > 0 && (
                  <div>
                    <strong style={{ fontSize: '13px' }}>Teams: </strong>
                    {viewingForm.targetTeamIds.map(id => (
                      <span key={id} className="badge badge-default" style={{ marginRight: '4px' }}>
                        {teams.find(t => t.id === id)?.name || id}
                      </span>
                    ))}
                  </div>
                )}
                {viewingForm.targetGroupIds?.length > 0 && (
                  <div>
                    <strong style={{ fontSize: '13px' }}>Groups: </strong>
                    {viewingForm.targetGroupIds.map(id => (
                      <span key={id} className="badge badge-default" style={{ marginRight: '4px' }}>
                        {groups.find(g => g.id === id)?.name || id}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Requirements Spreadsheet Table */}
            <div className="mb-md">
              <div className="flex justify-between items-center mb-sm">
                <h5 style={{ margin: 0, fontSize: '15px', fontWeight: 600 }}>
                  Compliance Checklist Requirements (Spreadsheet)
                </h5>
                <span className="text-muted text-xs">
                  {viewingForm.requirements?.length || 1} required item(s)
                </span>
              </div>
              <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', overflow: 'hidden' }}>
                <table>
                  <thead>
                    <tr style={{ background: 'var(--bg)' }}>
                      <th style={{ width: '40px' }}>#</th>
                      <th>Requirement Item</th>
                      <th>Type</th>
                      <th>Mandatory</th>
                      <th>Expiry</th>
                      <th>Instructions / Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(viewingForm.requirements && viewingForm.requirements.length > 0 ? viewingForm.requirements : [
                      { name: viewingForm.title, type: viewingForm.type || 'Certificate', mandatory: true, expiryRequired: !!viewingForm.expiryRequired, notes: 'Standard club submission' }
                    ]).map((req, idx) => (
                      <tr key={idx}>
                        <td style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>{idx + 1}</td>
                        <td><strong>{req.name}</strong></td>
                        <td><span className="badge badge-info" style={{ fontSize: '11px' }}>{req.type}</span></td>
                        <td>{req.mandatory ? <span className="badge badge-danger">Required</span> : <span className="badge badge-default">Optional</span>}</td>
                        <td>{req.expiryRequired ? <span className="badge badge-warning">Expiry Date</span> : <span className="text-muted">No</span>}</td>
                        <td className="text-muted text-sm">{req.notes || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Actions */}
            <div className="form-actions mt-lg">
              <button className="btn btn-outline danger" onClick={() => handleDeleteForm(viewingForm)} disabled={isUpdating}>
                <Trash2 size={16} /> Delete Form
              </button>
              <div className="flex gap-sm">
                <button className="btn btn-outline" onClick={() => setViewingForm(null)}>Close</button>
                <button className="btn btn-primary" onClick={() => openEditForm(viewingForm)}>
                  <Edit2 size={16} /> Edit Form
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Create / Edit Form Modal with Spreadsheet Matrix */}
      <Modal 
        title={editingFormId ? "Edit Compliance Form" : "Create Custom Compliance Form"}
        open={showFormModal}
        onClose={() => setShowFormModal(false)}
        extraWide={true}
      >
        <div>
          {/* Top Form Fields */}
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '16px' }}>
            <div className="form-group">
              <label>Form Title <span className="text-danger">*</span></label>
              <input 
                className="form-control" 
                placeholder="e.g. Coach Accreditation & Child Safety Clearance" 
                value={formState.title}
                onChange={(e) => setFormState({ ...formState, title: e.target.value })}
                required
              />
            </div>
            <div className="form-group">
              <label>Primary Document Type</label>
              <select 
                className="form-control"
                value={formState.type}
                onChange={(e) => setFormState({ ...formState, type: e.target.value })}
              >
                <option value="Certificate">Certificate</option>
                <option value="ID">Identification (ID)</option>
                <option value="Policy Agreement">Policy Agreement</option>
                <option value="Medical">Medical Document</option>
                <option value="Police Clearance">Police Clearance</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>

          <div className="form-group">
            <label>Description / Club Instructions</label>
            <input 
              className="form-control"
              placeholder="e.g. Required for all registered coaches and team managers before round 1"
              value={formState.description}
              onChange={(e) => setFormState({ ...formState, description: e.target.value })}
            />
          </div>

          {/* Linking to Teams and Groups */}
          <div className="card mb-md" style={{ background: '#f8fafc', padding: '16px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)' }}>
            <div className="flex justify-between items-center mb-sm">
              <label style={{ margin: 0, fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Users size={16} style={{ color: '#0D9488' }} /> Who needs to do this?
              </label>
              <div style={{ display: 'flex', background: '#e2e8f0', padding: 3, borderRadius: 8, gap: 4, flexWrap: 'wrap' }}>
                <button 
                  type="button"
                  style={{
                    border: 'none',
                    background: formState.targetType === 'all' ? '#0D9488' : 'transparent',
                    color: formState.targetType === 'all' ? '#fff' : 'var(--text-secondary)',
                    fontWeight: 700,
                    fontSize: 12,
                    padding: '5px 12px',
                    borderRadius: 6,
                    cursor: 'pointer'
                  }}
                  onClick={() => setFormState({ ...formState, targetType: 'all' })}
                >
                  Entire Club
                </button>
                <button 
                  type="button"
                  style={{
                    border: 'none',
                    background: formState.targetType === 'specific' ? '#0D9488' : 'transparent',
                    color: formState.targetType === 'specific' ? '#fff' : 'var(--text-secondary)',
                    fontWeight: 700,
                    fontSize: 12,
                    padding: '5px 12px',
                    borderRadius: 6,
                    cursor: 'pointer'
                  }}
                  onClick={() => setFormState({ ...formState, targetType: 'specific' })}
                >
                  Specific Teams / Groups
                </button>
                <button 
                  type="button"
                  style={{
                    border: 'none',
                    background: formState.targetType === 'individuals' ? '#0D9488' : 'transparent',
                    color: formState.targetType === 'individuals' ? '#fff' : 'var(--text-secondary)',
                    fontWeight: 700,
                    fontSize: 12,
                    padding: '5px 12px',
                    borderRadius: 6,
                    cursor: 'pointer'
                  }}
                  onClick={() => setFormState({ ...formState, targetType: 'individuals' })}
                >
                  Individuals
                </button>
              </div>
            </div>

            {formState.targetType === 'individuals' && (
              <div style={{ marginTop: '12px' }}>
                <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
                  Select people ({(formState.targetUserIds || []).length} selected)
                </label>
                {(formState.targetUserIds || []).length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
                    {(formState.targetUserIds || []).map(uid => {
                      const person = members.find(m => m.id === uid || m.uid === uid);
                      return (
                        <span key={uid} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: '#F0FDFA', border: '1px solid #99F6E4', color: '#0F766E', borderRadius: '999px', padding: '4px 10px', fontSize: '12px', fontWeight: 600 }}>
                          <span>{person ? person.name : uid}</span>
                          {person?.roleLabel && (
                            <span style={{ fontSize: '11px', fontWeight: 500, color: '#0D9488' }}>({person.roleLabel})</span>
                          )}
                          <button
                            type="button"
                            onClick={() => setFormState(f => ({ ...f, targetUserIds: (f.targetUserIds || []).filter(id => id !== uid) }))}
                            style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: '#0F766E', fontWeight: 800, lineHeight: 1 }}
                            aria-label="Remove person"
                          >
                            ×
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}
                <input
                  type="text"
                  className="form-control"
                  placeholder="Search people by name, role, or team…"
                  value={individualSearch}
                  onChange={e => setIndividualSearch(e.target.value)}
                  style={{ marginBottom: '8px' }}
                />
                <div style={{ maxHeight: '200px', overflowY: 'auto', border: '1px solid var(--border)', borderRadius: '8px', background: '#ffffff' }}>
                  {members
                    .filter(m => {
                      const q = individualSearch.trim().toLowerCase();
                      if (!q) return true;
                      return m.name.toLowerCase().includes(q) || (m.fullRoleLabel || m.roleLabel).toLowerCase().includes(q) || m.teamLabel.toLowerCase().includes(q) || m.email.toLowerCase().includes(q);
                    })
                    .map(m => {
                      const targetId = m.uid || m.id;
                      const isChecked = (formState.targetUserIds || []).includes(targetId) || (formState.targetUserIds || []).includes(m.id);
                      return (
                        <label
                          key={m.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '10px',
                            padding: '8px 12px',
                            borderBottom: '1px solid #F1F5F9',
                            cursor: 'pointer',
                            background: isChecked ? '#F0FDFA' : 'transparent',
                            margin: 0
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                            <input
                              type="checkbox"
                              checked={isChecked}
                              style={{ accentColor: '#0D9488' }}
                              onChange={() => {
                                setFormState(f => {
                                  const curr = f.targetUserIds || [];
                                  const next = isChecked
                                    ? curr.filter(id => id !== targetId && id !== m.id)
                                    : [...curr, targetId];
                                  return { ...f, targetUserIds: next };
                                });
                              }}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>{m.name}</div>
                              <div style={{ fontSize: '11px', color: '#64748B' }}>{m.roleLabel} • {m.teamLabel}</div>
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  {members.length === 0 && (
                    <div style={{ padding: '14px', textAlign: 'center', fontSize: '12px', color: '#64748B' }}>
                      No club members found.
                    </div>
                  )}
                </div>
              </div>
            )}

            {formState.targetType === 'specific' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginTop: '12px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
                    Select Teams
                  </label>
                  <MultiSelect
                    options={teams.map(t => ({ id: t.id, name: t.name }))}
                    selectedValues={formState.targetTeamIds}
                    onChange={(vals) => setFormState({ ...formState, targetTeamIds: vals })}
                    placeholder="Search and select teams..."
                  />
                </div>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
                    Select Groups
                  </label>
                  <MultiSelect
                    options={groups.map(g => ({ id: g.id, name: g.name }))}
                    selectedValues={formState.targetGroupIds}
                    onChange={(vals) => setFormState({ ...formState, targetGroupIds: vals })}
                    placeholder="Search and select groups..."
                  />
                </div>
              </div>
            )}
          </div>

          {/* Spreadsheet Checklist Builder */}
          <div className="mb-md">
            <div className="flex justify-between items-center mb-sm">
              <div>
                <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <ListChecks size={18} style={{ color: '#0D9488' }} />
                  What's needed
                </h4>
                <p className="text-muted text-xs" style={{ margin: '2px 0 0 0' }}>
                  List all documents, certificates, and check items that staff, coaches, or players must submit.
                </p>
              </div>
              <div className="flex gap-xs" style={{ alignItems: 'center' }}>
                <span className="text-xs text-muted" style={{ marginRight: '4px' }}>Quick Presets:</span>
                <button type="button" className="btn btn-outline btn-sm" style={{ padding: '4px 10px', fontSize: '11px', borderRadius: '8px' }} onClick={() => applyPresetPack('coach')}>
                  + Coach Pack
                </button>
                <button type="button" className="btn btn-outline btn-sm" style={{ padding: '4px 10px', fontSize: '11px', borderRadius: '8px' }} onClick={() => applyPresetPack('volunteer')}>
                  + Volunteer Pack
                </button>
                <button type="button" className="btn btn-outline btn-sm" style={{ padding: '4px 10px', fontSize: '11px', borderRadius: '8px' }} onClick={() => applyPresetPack('player')}>
                  + Player Pack
                </button>
              </div>
            </div>

            {/* Spreadsheet Table */}
            <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', overflowX: 'auto', background: '#fff' }}>
              <table className="compliance-matrix-table" style={{ margin: 0, minWidth: '700px' }}>
                <thead>
                  <tr>
                    <th style={{ width: '30px' }}>#</th>
                    <th style={{ minWidth: '220px' }}>Requirement / Checklist Item</th>
                    <th style={{ width: '150px' }}>Type</th>
                    <th style={{ width: '100px', textAlign: 'center' }}>Mandatory</th>
                    <th style={{ width: '110px', textAlign: 'center' }}>Needs Expiry</th>
                    <th style={{ minWidth: '180px' }}>Notes / Instructions</th>
                    <th style={{ width: '50px', textAlign: 'center' }}></th>
                  </tr>
                </thead>
                <tbody>
                  {formState.requirements.map((row, index) => (
                    <tr key={index}>
                      <td style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>
                        {index + 1}
                      </td>
                      <td>
                        <input 
                          type="text" 
                          className="form-control" 
                          placeholder="e.g. Working With Children Check (WWCC)"
                          value={row.name}
                          onChange={(e) => updateRequirementRow(index, 'name', e.target.value)}
                          required
                        />
                      </td>
                      <td>
                        <select 
                          className="form-control"
                          value={row.type}
                          onChange={(e) => updateRequirementRow(index, 'type', e.target.value)}
                        >
                          <option value="Certificate">Certificate</option>
                          <option value="Police Clearance">Police Clearance</option>
                          <option value="ID">Identification (ID)</option>
                          <option value="Medical">Medical Clearance</option>
                          <option value="Policy Agreement">Policy Agreement</option>
                          <option value="Course Completion">Course</option>
                          <option value="Other">Other</option>
                        </select>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <input 
                          type="checkbox" 
                          checked={row.mandatory}
                          onChange={(e) => updateRequirementRow(index, 'mandatory', e.target.checked)}
                        />
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <input 
                          type="checkbox" 
                          checked={row.expiryRequired}
                          onChange={(e) => updateRequirementRow(index, 'expiryRequired', e.target.checked)}
                        />
                      </td>
                      <td>
                        <input 
                          type="text" 
                          className="form-control" 
                          placeholder="Instructions for staff or player..."
                          value={row.notes || ''}
                          onChange={(e) => updateRequirementRow(index, 'notes', e.target.value)}
                        />
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <button 
                          type="button" 
                          className="btn-icon danger" 
                          onClick={() => removeRequirementRow(index)}
                          title="Remove row"
                          disabled={formState.requirements.length <= 1}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={{ marginTop: '12px' }}>
              <button 
                type="button" 
                className="btn btn-outline btn-sm" 
                onClick={addRequirementRow}
              >
                <Plus size={14} /> Add Requirement Item
              </button>
            </div>
          </div>

          {/* Form Actions */}
          <div className="form-actions" style={{ marginTop: '24px' }}>
            <button className="btn btn-outline" onClick={() => setShowFormModal(false)}>Cancel</button>
            <button
              className="btn btn-primary"
              onClick={handleSaveForm}
              disabled={isUpdating}
              style={{ background: '#0D9488', borderColor: '#0D9488' }}
            >
              {isUpdating ? 'Saving...' : editingFormId ? 'Save Changes' : 'Create Compliance Form'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default Compliance;
