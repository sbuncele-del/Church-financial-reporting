import { useState } from 'react';
import { platformService } from '../../services/platformService';
import type { OrgUnit, OrgUnitType } from '../../types';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { TIER_LABEL } from './shared';

const TYPES: OrgUnitType[] = ['apostles_table', 'global_council', 'national_council', 'local_church'];

interface Props {
  onClose: () => void;
  onCreated: (ou: OrgUnit) => void;
  defaultType?: OrgUnitType;
  parentId?: number;
}

export default function CreateCouncilModal({ onClose, onCreated, defaultType, parentId }: Props) {
  const [name, setName] = useState('');
  const [type, setType] = useState<OrgUnitType>(defaultType ?? 'national_council');
  const [country, setCountry] = useState('South Africa');
  const [city, setCity] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { setError('Name is required'); return; }
    setSaving(true);
    setError('');
    try {
      const ou = await platformService.createCouncil({
        name: name.trim(),
        type,
        country: country.trim(),
        city: city.trim() || undefined,
        parent_id: parentId,
      });
      onCreated(ou);
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Failed to create council');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="relative w-full max-w-md rounded-2xl bg-white shadow-2xl p-6">
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          aria-label="Close"
        >
          <XMarkIcon className="w-5 h-5" />
        </button>

        <h2 className="text-lg font-bold text-slate-900 mb-1">New Governance Council</h2>
        <p className="text-sm text-slate-500 mb-5">Add a new tier to the Direction of Data hierarchy.</p>

        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
        )}

        <form onSubmit={save} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Council Name *</label>
            <input
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              placeholder="e.g. South Africa National Council"
              value={name}
              onChange={e => setName(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Tier *</label>
            <select
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              value={type}
              onChange={e => setType(e.target.value as OrgUnitType)}
            >
              {TYPES.map(t => (
                <option key={t} value={t}>{TIER_LABEL[t]}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Country</label>
              <input
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                value={country}
                onChange={e => setCountry(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">City</label>
              <input
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                placeholder="optional"
                value={city}
                onChange={e => setCity(e.target.value)}
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50 transition-colors"
            >
              {saving ? 'Creating…' : 'Create Council'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
