import { useState } from 'react';
import { supabase } from './supabase';

type Props = {
  onCreated: () => void | Promise<void>;
};

const CHARS = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomPassword() {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => CHARS[b % CHARS.length]).join('');
}

// "Nguyễn Văn An" -> "nguyen.van.an"
function suggestUsername(name: string) {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 30);
}

export default function CreateAccount({ onCreated }: Props) {
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [touched, setTouched] = useState(false);
  const [password, setPassword] = useState(randomPassword());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState('');
  const [copied, setCopied] = useState(false);

  function changeName(value: string) {
    setFullName(value);
    if (!touched) setUsername(suggestUsername(value));
  }

  async function create() {
    if (busy) return;
    setBusy(true);
    setError('');
    setResult('');
    setCopied(false);

    try {
      const { data, error } = await supabase.functions.invoke('create-user', {
        body: { full_name: fullName, username, password },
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

      setResult(
        [
          'Tài khoản SDTC Collab+',
          `Họ tên: ${data?.full_name ?? fullName}`,
          `Link: ${window.location.origin}`,
          `Tên đăng nhập: ${data?.username ?? username}`,
          `Mật khẩu: ${password}`,
        ].join('\n')
      );

      setFullName('');
      setUsername('');
      setTouched(false);
      setPassword(randomPassword());

      await onCreated();
    } catch (e) {
      setError((e as Error).message || 'Không tạo được tài khoản');
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(result);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="panel">
      <h2>Tạo tài khoản CTV</h2>

      <p className="muted">
        CTV đăng nhập bằng tên đăng nhập và mật khẩu bạn cấp, không cần email.
      </p>

      <label>Họ tên</label>
      <input
        value={fullName}
        onChange={(e) => changeName(e.target.value)}
        placeholder="Ví dụ: Nguyễn Văn An"
      />

      <label>Tên đăng nhập</label>
      <input
        value={username}
        onChange={(e) => {
          setTouched(true);
          setUsername(e.target.value.toLowerCase());
        }}
        placeholder="nguyen.van.an"
        autoCapitalize="none"
        autoCorrect="off"
      />

      <label>Mật khẩu (tối thiểu 8 ký tự)</label>
      <input value={password} onChange={(e) => setPassword(e.target.value)} />

      <button
        className="secondary-btn"
        type="button"
        disabled={busy}
        onClick={() => setPassword(randomPassword())}
      >
        Tạo mật khẩu khác
      </button>

      {error && <div className="error-box">{error}</div>}

      <button
        className="primary-btn"
        type="button"
        disabled={busy || !fullName.trim() || !username || password.length < 8}
        onClick={create}
      >
        {busy ? 'Đang tạo...' : 'Tạo tài khoản'}
      </button>

      {result && (
        <div className="success-box">
          <strong>Đã tạo tài khoản.</strong> Mật khẩu chỉ hiện lúc này, hãy gửi
          cho CTV ngay:
          <textarea
            readOnly
            value={result}
            rows={5}
            style={{ width: '100%', marginTop: 8 }}
            onFocus={(e) => e.currentTarget.select()}
          />
          <button className="secondary-btn" type="button" onClick={copy}>
            {copied ? 'Đã sao chép' : 'Sao chép'}
          </button>
        </div>
      )}
    </section>
  );
}
