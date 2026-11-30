import { useEffect, useState, type FormEvent } from 'react';
import api from '../../services/api';
import { errorMessage, roleName, type Role } from '../dod/model';
import { FinanceDialog, surfaceClass } from '../finance/FinanceWorkspace';

type Profile = {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  is_active: boolean;
  role: Role | null;
};

export default function AccountMaintenance() {
  const [profiles, setProfiles] = useState<Profile[] | null>(null);
  const [selected, setSelected] = useState<Profile | null>(null);
  const [retry, setRetry] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const request = new AbortController();
    api.get<Profile[]>('/dod/profiles', { signal: request.signal }).then(
      ({ data }) => { if (!request.signal.aborted) setProfiles(data); },
      error => { if (!request.signal.aborted) setLoadError(errorMessage(error)); },
    );
    return () => request.abort();
  }, [retry]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || saving) return;
    const values = new FormData(event.currentTarget);
    const fields = {
      first_name: String(values.get('first_name')).trim(),
      last_name: String(values.get('last_name')).trim(),
      email: String(values.get('email')).trim().toLowerCase(),
    };
    setSaving(true);
    setSaveError('');
    try {
      await api.put(`/dod/profiles/${selected.id}`, fields);
      setProfiles(current => current?.map(profile => profile.id === selected.id ? { ...profile, ...fields } : profile) ?? null);
      setNotice(`Profile for ${fields.first_name} ${fields.last_name} updated.`);
      setSelected(null);
    } catch (error) {
      setSaveError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950">User profiles</h1>
        <p className="mt-1 text-sm text-slate-600">Maintain account names and sign-in email addresses for your church.</p>
      </div>
      {notice && <p role="status" className="rounded-lg bg-teal-50 p-3 text-sm text-teal-950">{notice}</p>}
      <section className={surfaceClass} aria-label="Church accounts">
        {loadError ? <div role="alert" className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <p>{loadError}</p>
          <button type="button" className="btn-secondary" onClick={() => { setLoadError(''); setRetry(value => value + 1); }}>Try again</button>
        </div> : !profiles ? <p role="status" className="p-4 text-sm text-slate-600">Loading profiles…</p>
          : profiles.length === 0 ? <p className="p-4 text-sm text-slate-600">No profiles to maintain.</p>
          : <ul className="divide-y divide-slate-100">
            {profiles.map(profile => (
              <li key={profile.id} className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold text-slate-950">{profile.first_name} {profile.last_name}</p>
                  <p className="break-all text-sm text-slate-600">{profile.email}</p>
                  <p className="mt-1 text-xs text-slate-600">
                    {profile.role ? roleName(profile.role) : 'Church account'}{!profile.is_active && ' · Inactive'}
                  </p>
                </div>
                <button type="button" className="btn-secondary" onClick={() => { setSaveError(''); setNotice(''); setSelected(profile); }}>
                  Edit profile<span className="sr-only"> for {profile.first_name} {profile.last_name}</span>
                </button>
              </li>
            ))}
          </ul>}
      </section>
      <FinanceDialog open={Boolean(selected)} onClose={() => { if (!saving) setSelected(null); }} title="Edit user profile">
        {selected && <form key={selected.id} onSubmit={save} className="space-y-4 p-5 sm:p-6">
          {saveError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-900">{saveError}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium">First name
              <input className="input mt-1" name="first_name" defaultValue={selected.first_name} required maxLength={100} />
            </label>
            <label className="text-sm font-medium">Last name
              <input className="input mt-1" name="last_name" defaultValue={selected.last_name} required maxLength={100} />
            </label>
          </div>
          <label className="block text-sm font-medium">Sign-in email
            <input className="input mt-1" name="email" type="email" defaultValue={selected.email} required maxLength={255} />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn-secondary" disabled={saving} onClick={() => setSelected(null)}>Cancel</button>
            <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save profile'}</button>
          </div>
        </form>}
      </FinanceDialog>
    </div>
  );
}
