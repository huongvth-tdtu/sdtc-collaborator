import { useState } from 'react';
import { supabase } from './supabase';

export default function ChangePassword() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  function close() {
    setOpen(false);
    setCurrent('');
    setNext('');
    setAgain('');
    setError('');
    setDone(false);
  }

  async function save() {
    if (busy) return;
    setError('');
    setDone(false);

    if (next.length < 8) return setError('Mật khẩu mới phải có ít nhất 8 ký tự');
    if (next !== again) return setError('Hai lần nhập mật khẩu mới chưa giống nhau');
    if (next === current) return setError('Mật khẩu mới phải khác mật khẩu hiện tại');

    setBusy(true);

    try {
      const { data } = await supabase.auth.getUser();
      const email = data.user?.email;

      if (!email) throw new Error('Phiên đăng nhập đã hết hạn, hãy đăng nhập lại');

      // Xác nhận mật khẩu hiện tại trước khi đổi
      const check = await supabase.auth.signInWithPassword({
        email,
        password: current,
      });
      if (check.error) throw new Error('Mật khẩu hiện tại không đúng');

      const update = await supabase.auth.updateUser({ password: next });
      if (update.error) throw new Error(update.error.message);

      setCurrent('');
      setNext('');
      setAgain('');
      setDone(true);
    } catch (e) {
      setError((e as Error).message || 'Không đổi được mật khẩu');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button className="secondary-btn" type="button" onClick={() => setOpen(true)}>
        Đổi mật khẩu
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(16, 54, 93, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            zIndex: 1000,
          }}
        >
          <div
            className="panel"
            style={{ width: '100%', maxWidth: 380, maxHeight: '90vh', overflow: 'auto', margin: 0 }}
          >
            <h2>Đổi mật khẩu</h2>

            <label>Mật khẩu hiện tại</label>
            <input
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />

            <label>Mật khẩu mới (tối thiểu 8 ký tự)</label>
            <input
              type="password"
              autoComplete="new-password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
            />

            <label>Nhập lại mật khẩu mới</label>
            <input
              type="password"
              autoComplete="new-password"
              value={again}
              onChange={(e) => setAgain(e.target.value)}
            />

            {error && <div className="error-box">{error}</div>}
            {done && <div className="success-box">Đã đổi mật khẩu thành công.</div>}

            <button
              className="primary-btn"
              type="button"
              disabled={busy || !current || !next || !again}
              onClick={save}
            >
              {busy ? 'Đang lưu...' : 'Lưu mật khẩu mới'}
            </button>{' '}
            <button className="secondary-btn" type="button" disabled={busy} onClick={close}>
              {done ? 'Đóng' : 'Hủy'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
