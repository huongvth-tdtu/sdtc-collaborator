import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import CreateAccount from './CreateAccount';

type Ctv = {
  id: string;
  full_name: string;
  email: string | null;
  active: boolean;
};

type Props = {
  onChanged: () => void | Promise<void>;
};

export default function ManageAccounts({ onChanged }: Props) {
  const [list, setList] = useState<Ctv[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [confirmId, setConfirmId] = useState('');
  const [openId, setOpenId] = useState('');
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [newPass, setNewPass] = useState<{
    name: string;
    username: string;
    password: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, email, active')
      .eq('role', 'staff')
      .order('full_name');

    if (error) {
      setError(error.message);
    } else {
      setList((data ?? []) as Ctv[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(action: 'lock' | 'unlock' | 'delete' | 'reset', ctv: Ctv) {
    if (busyId) return;
    setBusyId(ctv.id);
    setError('');
    setNotice('');
    setNewPass(null);
    setCopied(false);

    try {
      const { data, error } = await supabase.functions.invoke('manage-user', {
        body: { action, user_id: ctv.id },
      });

      if (error) {
        let message = error.message;
        const ctx = (error as { context?: Response }).context;
        if (ctx && typeof ctx.json === 'function') {
          try {
            const body = await ctx.json();
            if (body?.error) message = body.error;
          } catch {
            // giữ nguyên thông báo mặc định
          }
        }
        throw new Error(message);
      }

      setConfirmId('');
      if (action === 'reset') {
        setNewPass({
          name: ctv.full_name,
          username: (ctv.email ?? '').split('@')[0],
          password: String(data?.password ?? ''),
        });
      }
      setNotice(
        action === 'reset'
          ? ''
          : action === 'delete'
          ? `Đã xóa vĩnh viễn ${ctv.full_name}`
          : action === 'lock'
            ? `Đã khóa tài khoản ${ctv.full_name}`
            : `Đã mở khóa tài khoản ${ctv.full_name}`
      );

      await load();
      await onChanged();
    } catch (e) {
      setError((e as Error).message || 'Không thực hiện được');
    } finally {
      setBusyId('');
    }
  }

  const q = query.trim().toLowerCase();
  const shown = q
    ? list.filter(
        (c) =>
          c.full_name.toLowerCase().includes(q) ||
          (c.email ?? '').toLowerCase().includes(q)
      )
    : list;

  return (
    <>
      <details style={{ marginBottom: 20 }}>
        <summary
          className="panel"
          style={{
            cursor: 'pointer',
            fontSize: 18,
            fontWeight: 700,
            marginBottom: 0,
          }}
        >
          Tạo tài khoản CTV (bấm để mở)
        </summary>
        <div style={{ marginTop: 12 }}>
          <CreateAccount
            onCreated={async () => {
              await load();
              await onChanged();
            }}
          />
        </div>
      </details>

      <section className="panel">
        <h2>Danh sách CTV ({list.length})</h2>

        <input
          value={query}
          placeholder="Tìm theo tên hoặc tên đăng nhập"
          onChange={(e) => setQuery(e.target.value)}
        />

        {loading && <p className="muted">Đang tải...</p>}
        {!loading && !shown.length && (
          <p className="muted" style={{ marginTop: 12 }}>
            {list.length ? 'Không tìm thấy CTV nào.' : 'Chưa có CTV nào.'}
          </p>
        )}

        {error && <div className="error-box">{error}</div>}
        {notice && <div className="success-box">{notice}</div>}
        {newPass && (
          <div className="success-box">
            Mật khẩu mới của <strong>{newPass.name}</strong>
            <br />
            Tên đăng nhập: <strong>{newPass.username}</strong>
            <br />
            Mật khẩu:{' '}
            <strong style={{ fontSize: 20, letterSpacing: 1 }}>
              {newPass.password}
            </strong>
            <div style={{ marginTop: 8, display: 'flex', gap: 8 }}>
              <button
                className="secondary-btn"
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(newPass.password);
                    setCopied(true);
                  } catch {
                    // không sao chép được thì tự chép tay
                  }
                }}
              >
                {copied ? 'Đã sao chép' : 'Sao chép mật khẩu'}
              </button>
              <button
                className="secondary-btn"
                type="button"
                onClick={() => setNewPass(null)}
              >
                Đóng
              </button>
            </div>
            <small>
              Mật khẩu chỉ hiện một lần, hãy gửi cho CTV ngay. CTV có thể tự
              đổi lại trong app.
            </small>
          </div>
        )}

        <div style={{ marginTop: 8 }}>
          {shown.map((c) => {
            const isOpen = openId === c.id;
            return (
              <div key={c.id} style={{ borderTop: '1px solid #dfe6ef' }}>
                <button
                  type="button"
                  onClick={() => {
                    setOpenId(isOpen ? '' : c.id);
                    setConfirmId('');
                  }}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '10px 0',
                    background: 'none',
                    border: 0,
                    textAlign: 'left',
                    color: 'inherit',
                  }}
                >
                  <span className={`avatar${c.active ? '' : ' off'}`}>
                    {c.full_name
                      .trim()
                      .split(/\s+/)
                      .slice(-2)
                      .map((w) => w[0])
                      .join('')
                      .toUpperCase()}
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <strong>{c.full_name}</strong>
                    <br />
                    <small className="muted">
                      {c.active ? 'Đang hoạt động' : 'Đã khóa'}
                    </small>
                  </span>
                  <span aria-hidden="true">{isOpen ? '▴' : '▾'}</span>
                </button>

                {isOpen && (
                  <div style={{ padding: '0 0 12px 52px' }}>
                    <p className="muted" style={{ marginBottom: 8 }}>
                      Tên đăng nhập:{' '}
                      <strong>
                        {(c.email ?? '').split('@')[0] || '(chưa có)'}
                      </strong>
                    </p>

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        className="secondary-btn"
                        type="button"
                        disabled={!!busyId}
                        onClick={() => act(c.active ? 'lock' : 'unlock', c)}
                      >
                        {busyId === c.id
                          ? 'Đang xử lý...'
                          : c.active
                            ? 'Khóa'
                            : 'Mở khóa'}
                      </button>

                      <button
                        className="secondary-btn"
                        type="button"
                        disabled={!!busyId}
                        onClick={() =>
                          setConfirmId(
                            confirmId === 'reset:' + c.id ? '' : 'reset:' + c.id
                          )
                        }
                      >
                        Cấp lại mật khẩu
                      </button>

                      <button
                        className="secondary-btn"
                        type="button"
                        disabled={!!busyId}
                        onClick={() =>
                          setConfirmId(confirmId === c.id ? '' : c.id)
                        }
                      >
                        Xóa
                      </button>
                    </div>

                    {confirmId === 'reset:' + c.id && (
                      <div className="error-box" style={{ marginTop: 10 }}>
                        Cấp lại mật khẩu cho <strong>{c.full_name}</strong>?
                        Mật khẩu cũ sẽ không dùng được nữa.
                        <div style={{ marginTop: 8, display: 'flex', gap: 8 }}>
                          <button
                            className="primary-btn"
                            type="button"
                            disabled={!!busyId}
                            onClick={() => act('reset', c)}
                          >
                            {busyId === c.id ? 'Đang xử lý...' : 'Cấp lại'}
                          </button>
                          <button
                            className="secondary-btn"
                            type="button"
                            disabled={!!busyId}
                            onClick={() => setConfirmId('')}
                          >
                            Hủy
                          </button>
                        </div>
                      </div>
                    )}

                    {confirmId === c.id && (
                      <div className="error-box" style={{ marginTop: 10 }}>
                        Xóa vĩnh viễn <strong>{c.full_name}</strong>? Toàn bộ
                        đăng ký, điểm danh và giờ bù của người này sẽ mất và
                        không khôi phục được. Nếu chỉ muốn họ ngừng dùng app,
                        hãy bấm Khóa thay vì Xóa.
                        <div style={{ marginTop: 8, display: 'flex', gap: 8 }}>
                          <button
                            className="primary-btn"
                            type="button"
                            disabled={!!busyId}
                            onClick={() => act('delete', c)}
                          >
                            Xóa vĩnh viễn
                          </button>
                          <button
                            className="secondary-btn"
                            type="button"
                            disabled={!!busyId}
                            onClick={() => setConfirmId('')}
                          >
                            Hủy
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}
