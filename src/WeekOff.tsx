import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';

type Props = {
  weekId: string;
  open: boolean;
  published: boolean;
  isAdmin: boolean;
  registered: boolean;
  userId: string;
};

type OffRow = {
  user_id: string;
  reason: string | null;
};

type Person = {
  id: string;
  full_name: string;
};

export default function WeekOff({
  weekId,
  open,
  published,
  isAdmin,
  registered,
  userId,
}: Props) {
  const [offs, setOffs] = useState<OffRow[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [registeredIds, setRegisteredIds] = useState<string[]>([]);
  const [prevOff, setPrevOff] = useState<string[]>([]);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const offQuery = await supabase
      .from('week_off')
      .select('user_id, reason')
      .eq('week_id', weekId);

    if (offQuery.error) {
      setError(offQuery.error.message);
      return;
    }

    setOffs((offQuery.data ?? []) as OffRow[]);

    const prev = await supabase.rpc('off_prev_week_users', { p_week: weekId });
    setPrevOff(((prev.data ?? []) as unknown as string[]).map(String));

    if (isAdmin) {
      const [p, r] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, full_name')
          .eq('role', 'staff')
          .eq('active', true)
          .order('full_name'),
        supabase.from('registrations').select('user_id').eq('week_id', weekId),
      ]);

      setPeople((p.data ?? []) as Person[]);
      setRegisteredIds(
        Array.from(new Set((r.data ?? []).map((x) => x.user_id as string)))
      );
    }
  }, [weekId, isAdmin]);

  useEffect(() => {
    setError('');
    setNotice('');
    setReason('');
    void load();
  }, [load, registered]);

  async function run(fn: () => PromiseLike<{ error: { message: string } | null }>, ok: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');

    try {
      const { error } = await fn();
      if (error) throw new Error(error.message);
      setNotice(ok);
      setReason('');
      await load();
    } catch (e) {
      setError((e as Error).message || 'Không thực hiện được');
    } finally {
      setBusy(false);
    }
  }

  if (isAdmin) {
    const offIds = offs.map((o) => o.user_id);
    const nameOf = (id: string) =>
      people.find((p) => p.id === id)?.full_name ?? '(tài khoản đã khóa hoặc đã xóa)';
    const waiting = people.filter(
      (p) => !registeredIds.includes(p.id) && !offIds.includes(p.id)
    );

    return (
      <section className="panel">
               <div className="stat-row">
          <div className="stat-tile">
            <b>{registeredIds.length}</b>
            <span>Đã đăng ký</span>
          </div>
          <div className="stat-tile">
            <b>{offs.length}</b>
            <span>Xin off</span>
          </div>
          <div className="stat-tile warn">
            <b>{waiting.length}</b>
            <span>Chưa phản hồi</span>
          </div>
        </div>

        <h2>Xin off và chưa phản hồi</h2>

        {error && <div className="error-box">{error}</div>}

        <p style={{ margin: '12px 0 6px' }}>
          <strong>Xin off tuần này ({offs.length})</strong>
        </p>
        {!offs.length && <p className="muted">Chưa có ai xin off.</p>}
        {offs.map((o) => (
          <p key={o.user_id} style={{ margin: '4px 0' }}>
            {nameOf(o.user_id)}
            {o.reason ? <span className="muted"> · {o.reason}</span> : null}
            {prevOff.includes(o.user_id) && (
              <span style={{ color: '#c4500a', fontWeight: 700 }}>
                {' '}
                ⚠ Xin off 2 tuần liên tiếp
              </span>
            )}
          </p>
        ))}

        <p style={{ margin: '16px 0 6px' }}>
          <strong>Chưa đăng ký, cũng chưa xin off ({waiting.length})</strong>
        </p>
        {!waiting.length && <p className="muted">Mọi CTV đều đã phản hồi.</p>}
        {waiting.map((p) => (
          <p key={p.id} style={{ margin: '4px 0' }}>
            {p.full_name}
          </p>
        ))}
      </section>
    );
  }

  const mine = offs.find((o) => o.user_id === userId);

  if (!mine && (registered || !open || published)) return null;

  return (
    <section className="panel">
      <h2>Xin off tuần này</h2>

      {error && <div className="error-box">{error}</div>}
      {notice && <div className="success-box">{notice}</div>}

      {mine ? (
        <>
          <p className="muted">
            Bạn đã xin off tuần này
            {mine.reason ? ` (lý do: ${mine.reason})` : ''}. Nếu đổi ý, bạn
            có thể hủy xin off hoặc đăng ký ca bên dưới.
          </p>

          {prevOff.includes(userId) && (
            <div className="error-box">
              Cảnh báo: bạn đã xin off 2 tuần liên tiếp, admin sẽ được thông
              báo.
            </div>
          )}

          {open && !published && (
            <button
              className="secondary-btn"
              type="button"
              disabled={busy}
              onClick={() =>
                run(
                  () => supabase.rpc('cancel_week_off', { p_week_id: weekId }),
                  'Đã hủy xin off'
                )
              }
            >
              Hủy xin off
            </button>
          )}
        </>
      ) : (
        <>
          <p className="muted">
            Tuần này bạn không thể trực? Bấm xin off để admin biết bạn nghỉ
            chứ không phải quên đăng ký.
          </p>

          {prevOff.includes(userId) && (
            <div className="error-box">
              Lưu ý: tuần trước bạn đã xin off. Nếu xin off tiếp, bạn sẽ bị
              cảnh báo vì off 2 tuần liên tiếp.
            </div>
          )}

          <label>Lý do (bắt buộc)</label>
          <input
            value={reason}
            maxLength={300}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ví dụ: Bận thi, về quê..."
          />

          <button
            className="secondary-btn"
            type="button"
            disabled={busy || !reason.trim()}
            onClick={() =>
              run(
                () =>
                  supabase.rpc('request_week_off', {
                    p_week_id: weekId,
                    p_reason: reason,
                  }),
                'Đã gửi xin off tuần này'
              )
            }
          >
            {busy ? 'Đang gửi...' : 'Xin off tuần này'}
          </button>
        </>
      )}
    </section>
  );
}
