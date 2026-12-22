import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { LeadSource } from '../../types/domain';
import { useCRMStore } from '../../store/useCRMStore';
import { leadsService } from '../../services/leadsService';
import { rupeesToPaise } from '../../utils/format';
import { Modal } from '../ui/Modal';

interface NewLeadModalProps {
  open: boolean;
  onClose: () => void;
}

const SOURCES: LeadSource[] = [
  'Website popup',
  'Estimator',
  'Ninja Form',
  'Instagram',
  'Referral',
  'Walk-in',
];

const LOCALITIES = [
  'Jubilee Hills',
  'Banjara Hills',
  'Gachibowli',
  'Kokapet',
  'Kondapur',
  'Madhapur',
  'Tellapur',
  'Manikonda',
  'Narsingi',
  'Financial District',
  'Kompally',
  'Begumpet',
  'Hitech City',
];

export const NewLeadModal: React.FC<NewLeadModalProps> = ({ open, onClose }) => {
  const { db, currentUser, pushToast } = useCRMStore();
  const navigate = useNavigate();

  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('+91 ');
  const [altPhone, setAltPhone] = useState('');
  const [locality, setLocality] = useState('Gachibowli');
  const [propertyType, setPropertyType] = useState('3BHK Flat');
  const [requirement, setRequirement] = useState('');
  const [budget, setBudget] = useState('1200000');
  const [source, setSource] = useState<LeadSource>('Website popup');
  const [ownerId, setOwnerId] = useState<string>('');
  const [createSeparateJob, setCreateSeparateJob] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const activeUsers = db.users.filter((u) => u.status === 'active');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setError('');
    setSaving(true);
    try {
      const res = await leadsService.createLead(
        {
          customerName,
          phone,
          altPhone: altPhone || undefined,
          locality,
          propertyType,
          requirement: requirement || `${propertyType} turnkey interiors`,
          estimatedBudgetPaise: rupeesToPaise(budget),
          source,
          ownerId: ownerId || null,
          createSeparateJob,
          idempotencyKey: `lead_${phone}_${Date.now()}`,
        },
        currentUser
      );
      if (res.warning) {
        pushToast(res.warning, 'warning');
      } else {
        pushToast(`Created lead ${res.lead.code} for ${res.lead.customerName}.`, 'success');
      }
      setCustomerName('');
      setPhone('+91 ');
      setAltPhone('');
      setRequirement('');
      setCreateSeparateJob(false);
      onClose();
      navigate(`/leads/${res.lead.id}`);
    } catch (err: any) {
      setError(err.message || 'Could not create lead.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New lead"
      subtitle="Duplicate +91 numbers automatically merge into open leads or reopen Lost leads."
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Customer name *</label>
            <input
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="e.g., Madhavi Reddy"
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Mobile (+91) *</label>
            <input
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98480 12345"
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Alt phone (optional)</label>
            <input
              value={altPhone}
              onChange={(e) => setAltPhone(e.target.value)}
              placeholder="+91 ..."
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Source</label>
            <select
              value={source}
              onChange={(e) => setSource(e.target.value as LeadSource)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
            >
              {SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Locality (Hyderabad)</label>
            <select
              value={locality}
              onChange={(e) => setLocality(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
            >
              {LOCALITIES.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Property type</label>
            <select
              value={propertyType}
              onChange={(e) => setPropertyType(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
            >
              {['2BHK Flat', '3BHK Flat', '4BHK Villa', 'Penthouse', 'Office', 'Clinic'].map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Est. budget (Rs)</label>
            <input
              type="number"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Assign owner</label>
            <select
              value={ownerId}
              onChange={(e) => setOwnerId(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
            >
              <option value="">Leave in shared New pool</option>
              {activeUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.id === currentUser?.id ? `Myself (${u.fullName})` : `${u.fullName} (${u.role})`}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Requirement</label>
          <textarea
            rows={2}
            value={requirement}
            onChange={(e) => setRequirement(e.target.value)}
            placeholder="e.g., Full 3BHK modular kitchen, brass foyer partition & wardrobes"
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
          />
        </div>

        <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
          <input
            type="checkbox"
            checked={createSeparateJob}
            onChange={(e) => setCreateSeparateJob(e.target.checked)}
          />
          Different job under an existing customer phone (creates linked lead)
        </label>

        {error && (
          <div className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800 dark:bg-red-950/60 dark:text-red-200">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium hover:bg-[var(--bg-hover)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[var(--brand)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--brand-hover)] disabled:opacity-60"
          >
            {saving ? 'Creating...' : 'Create lead'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
