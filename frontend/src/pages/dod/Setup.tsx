import { useEffect, useState, type FormEvent } from 'react';
import api from '../../services/api';
import { LEVELS, councilFor, errorMessage, roleName, type Council, type Role } from './model';

type Node = { id: number; name: string; level: Council; parent_id: number | null; church_id: number | null };
type SetupData = {
  nodes: Node[];
  churches: { id: number; name: string }[];
  assignments: { user_id: number; node_id: number; email: string; role: Role; is_active: boolean }[];
};
const PARENTS = { apostles: null, global: 'apostles', national: 'global', local: 'national' } as const;
const SURFACE = 'rounded-2xl border border-slate-200 bg-white p-4 sm:p-6';

export default function DODSetup() {
  const [setup, setSetup] = useState<SetupData | null>(null);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [level, setLevel] = useState<Council>('apostles');
  const [role, setRole] = useState<Role>('operations');
  const [newAccount, setNewAccount] = useState(false);
  const [revoke, setRevoke] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api.get<SetupData>('/dod/setup', { signal: controller.signal }).then(
      ({ data }) => setSetup(data),
      failure => { if (!controller.signal.aborted) setError(errorMessage(failure)); },
    );
    return () => controller.abort();
  }, [revision]);

  async function save(path: string, fields: Record<string, unknown>, message: string, form?: HTMLFormElement) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api.post(path, fields);
      form?.reset();
      setNotice(message);
      setRevoke(null);
      setRevision(value => value + 1);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  function createNode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    void save('/dod/nodes', {
      level, name: values.get('name'),
      ...(PARENTS[level] ? { parent_id: Number(values.get('parent')) } : {}),
      ...(level === 'local' ? { church_id: Number(values.get('church')) } : {}),
    }, 'Council saved.', form);
  }

  function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    void save(newAccount ? '/dod/accounts' : '/dod/assignments', {
      role, node_id: Number(values.get('node')), email: values.get('email'),
      ...(newAccount ? {
        first_name: values.get('first_name'), last_name: values.get('last_name'), password: values.get('password'),
      } : {}),
    }, 'DOD access assigned.', form);
  }

  if (!setup) return error
    ? <div role="alert" className={SURFACE}>{error} <button className="btn-secondary ml-2" onClick={() => { setError(''); setRevision(i => i + 1); }}>Retry</button></div>
    : <p role="status" className={SURFACE}>Loading the reporting structure…</p>;

  const nodes = new Map(setup.nodes.map(node => [node.id, node]));
  const linkedChurches = new Set(setup.nodes.map(node => node.church_id));
  const actionDisabled = busy || !setup.nodes.some(node => node.level === councilFor(role));

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-900">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-teal-50 p-4 text-sm text-teal-900">{notice}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={SURFACE}>
          <h2 className="text-lg font-semibold">Reporting structure</h2>
          <p className="mt-1 text-sm text-slate-600">Start with the Apostles Table and create each council beneath its reporting parent.</p>
          <form onSubmit={createNode} className="mt-4 grid gap-3">
            <label className="space-y-1 text-sm font-medium">Council level
              <select className="input" value={level} onChange={event => setLevel(event.target.value as Council)}>
                {[...LEVELS.slice(1)].reverse().map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-sm font-medium">Council name
              <input className="input" name="name" required maxLength={150} />
            </label>
            {PARENTS[level] && <label className="space-y-1 text-sm font-medium">Reports to
              <select key={level} className="input" name="parent" required defaultValue="">
                <option value="" disabled>Choose a parent council</option>
                {setup.nodes.filter(node => node.level === PARENTS[level]).map(node => <option key={node.id} value={node.id}>{node.name}</option>)}
              </select>
            </label>}
            {level === 'local' && <label className="space-y-1 text-sm font-medium">Existing church
              <select className="input" name="church" required defaultValue="">
                <option value="" disabled>Choose a church</option>
                {setup.churches.filter(church => !linkedChurches.has(church.id)).map(church => <option key={church.id} value={church.id}>{church.name}</option>)}
              </select>
            </label>}
            <button type="submit" className="btn-primary justify-self-start" disabled={busy}>Add council</button>
          </form>
        </section>
        <section className={SURFACE}>
          <h2 className="text-lg font-semibold">Assign DOD access</h2>
          <p className="mt-1 text-sm text-slate-600">Operations and Local Council use existing church accounts. Higher councils use dedicated accounts.</p>
          <form onSubmit={assign} className="mt-4 grid gap-3">
            <label className="space-y-1 text-sm font-medium">DOD role
              <select className="input" value={role} onChange={event => { setRole(event.target.value as Role); setNewAccount(false); }}>
                {LEVELS.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-sm font-medium">Reporting scope
              <select key={role} className="input" name="node" required defaultValue="">
                <option value="" disabled>Choose a council</option>
                {setup.nodes.filter(node => node.level === councilFor(role)).map(node => <option key={node.id} value={node.id}>{node.name}</option>)}
              </select>
            </label>
            {councilFor(role) !== 'local' && <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={newAccount} onChange={event => setNewAccount(event.target.checked)} />
              Create a dedicated council account
            </label>}
            <label className="space-y-1 text-sm font-medium">Email
              <input name="email" type="email" className="input" required maxLength={255} autoComplete="off" />
            </label>
            {newAccount && <>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-sm font-medium">First name
                  <input name="first_name" className="input" required maxLength={100} />
                </label>
                <label className="space-y-1 text-sm font-medium">Last name
                  <input name="last_name" className="input" required maxLength={100} />
                </label>
              </div>
              <label className="space-y-1 text-sm font-medium">Initial password
                <input name="password" type="password" className="input" required minLength={12} maxLength={128} autoComplete="new-password" />
              </label>
            </>}
            <button type="submit" className="btn-primary justify-self-start" disabled={actionDisabled}>Assign access</button>
          </form>
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={SURFACE}>
          <h2 className="text-lg font-semibold">Councils</h2>
          {setup.nodes.length === 0 && <p className="mt-3 text-sm text-slate-600">No councils have been set up.</p>}
          <ul className="mt-2 divide-y divide-slate-100">
            {setup.nodes.map(node => <li key={node.id} className="py-3">
              <p className="break-words text-sm font-semibold">{node.name}</p>
              <p className="text-xs text-slate-600">{roleName(node.level)}{node.parent_id !== null && ` · Reports to ${nodes.get(node.parent_id)?.name}`}</p>
            </li>)}
          </ul>
        </section>
        <section className={SURFACE}>
          <h2 className="text-lg font-semibold">Current assignments</h2>
          {setup.assignments.length === 0 && <p className="mt-3 text-sm text-slate-600">No DOD access has been assigned.</p>}
          <ul className="mt-2 divide-y divide-slate-100">
            {setup.assignments.map(item => <li key={item.user_id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0">
                <p className="break-all text-sm font-semibold">{item.email}</p>
                <p className="text-xs text-slate-600">{roleName(item.role)} · {nodes.get(item.node_id)?.name}{!item.is_active && ' · Inactive account'}</p>
              </div>
              {revoke === item.user_id
                ? <div className="flex gap-2">
                  <button type="button" className="btn-secondary px-2 py-1 text-xs" onClick={() => setRevoke(null)} disabled={busy}>Cancel</button>
                  <button type="button" className="btn-danger px-2 py-1 text-xs" disabled={busy}
                    onClick={() => void save(`/dod/assignments/${item.user_id}/revoke`, {}, 'DOD access revoked.')}>Confirm removal</button>
                </div>
                : <button type="button" className="rounded px-2 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-50"
                  onClick={() => setRevoke(item.user_id)} disabled={busy}>Remove access</button>}
            </li>)}
          </ul>
        </section>
      </div>
    </div>
  );
}
