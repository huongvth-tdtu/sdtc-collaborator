import { useEffect, useState } from 'react';
import { supabase } from './supabase';

const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY as
  | string
  | undefined;

type PushState =
  | 'loading'
  | 'unsupported'
  | 'needs-install'
  | 'unconfigured'
  | 'denied'
  | 'off'
  | 'on';

function isIOS() {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function isStandalone() {
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    nav.standalone === true
  );
}

function keyToBytes(base64Url: string) {
  const pad = '='.repeat((4 - (base64Url.length % 4)) % 4);
  const raw = atob((base64Url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function bytesToKey(buffer: ArrayBuffer | null) {
  if (!buffer) return '';
  let s = '';
  new Uint8Array(buffer).forEach((b) => {
    s += String.fromCharCode(b);
  });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function getRegistration() {
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
  ]);
}

async function saveSubscription(sub: PushSubscription) {
  const json = sub.toJSON();
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;

  if (!json.endpoint || !p256dh || !auth) {
    throw new Error('Không lấy được thông tin đăng ký thông báo');
  }

  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: json.endpoint,
    p_p256dh: p256dh,
    p_auth: auth,
  });

  if (error) throw error;
}

async function detectState(): Promise<PushState> {
  if (isIOS() && !isStandalone()) return 'needs-install';

  if (
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !('Notification' in window)
  ) {
    return 'unsupported';
  }

  if (!VAPID_PUBLIC_KEY) return 'unconfigured';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission !== 'granted') return 'off';

  const reg = await getRegistration();
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  return sub ? 'on' : 'off';
}

export default function PushButton() {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<PushState>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;

    (async () => {
      try {
        // Nếu thiết bị đã bật thông báo, gắn lại cho tài khoản đang đăng nhập
        // (trường hợp nhiều người dùng chung một điện thoại).
        if (
          VAPID_PUBLIC_KEY &&
          'serviceWorker' in navigator &&
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          const reg = await getRegistration();
          const sub = reg ? await reg.pushManager.getSubscription() : null;
          if (sub) await saveSubscription(sub);
        }
      } catch {
        // Bỏ qua: không ảnh hưởng việc dùng app.
      }

      const s = await detectState();
      if (alive) setState(s);
    })();

    return () => {
      alive = false;
    };
  }, []);

  async function enable() {
    if (busy || !VAPID_PUBLIC_KEY) return;
    setBusy(true);
    setError('');

    try {
      const permission = await Notification.requestPermission();

      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'denied' : 'off');
        throw new Error('Bạn chưa cho phép thông báo trên thiết bị này');
      }

      const reg = await getRegistration();
      if (!reg) {
        throw new Error('Chưa sẵn sàng, hãy tải lại trang rồi thử lại');
      }

      let sub = await reg.pushManager.getSubscription();

      // Đăng ký cũ dùng khóa khác thì làm lại
      if (
        sub &&
        bytesToKey(sub.options.applicationServerKey) !== VAPID_PUBLIC_KEY
      ) {
        await sub.unsubscribe();
        sub = null;
      }

      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyToBytes(VAPID_PUBLIC_KEY),
        });
      }

      await saveSubscription(sub);
      setState('on');
    } catch (e) {
      setError((e as Error).message || 'Không bật được thông báo');
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    if (busy) return;
    setBusy(true);
    setError('');

    try {
      const reg = await getRegistration();
      const sub = reg ? await reg.pushManager.getSubscription() : null;

      if (sub) {
        await supabase
          .from('push_subscriptions')
          .delete()
          .eq('endpoint', sub.endpoint);
        await sub.unsubscribe();
      }

      setState('off');
    } catch (e) {
      setError((e as Error).message || 'Không tắt được thông báo');
    } finally {
      setBusy(false);
    }
  }

  let content;

  if (state === 'loading') {
    content = <p className="muted">Đang kiểm tra...</p>;
  } else if (state === 'unsupported') {
    content = (
      <p className="muted">
        Trình duyệt hoặc thiết bị này chưa hỗ trợ thông báo. Hãy thử mở app
        bằng Chrome (Android) hoặc Safari (iPhone).
      </p>
    );
  } else if (state === 'needs-install') {
    content = (
      <p className="muted">
        Trên iPhone, hãy thêm app vào màn hình chính trước: bấm nút Chia sẻ
        trong Safari, chọn "Thêm vào MH chính", rồi mở app từ biểu tượng mới,
        đăng nhập lại và bấm vào chuông này.
      </p>
    );
  } else if (state === 'unconfigured') {
    content = (
      <p className="muted">
        Thông báo chưa được cấu hình. Vui lòng báo quản trị viên.
      </p>
    );
  } else if (state === 'denied') {
    content = (
      <p className="muted">
        Thông báo đang bị chặn. Hãy vào cài đặt của điện thoại (hoặc trình
        duyệt), cho phép thông báo cho app này, rồi mở lại.
      </p>
    );
  } else if (state === 'on') {
    content = (
      <>
        <p className="muted">
          Thông báo đang bật trên thiết bị này. Bạn sẽ nhận được lịch trực và
          lời nhắc đăng ký.
        </p>
        <button
  className="secondary-btn"
  type="button"
  disabled={busy}
  style={{
    backgroundColor: '#ffffff',
    color: '#dc2626',
    border: '1px solid #dc2626',
    marginTop: '15px',
    width: 'auto',
    padding: '7px 16px',
    fontSize: '12px',
    borderRadius: '6px',
  }}
  onClick={disable}
>
  Tắt thông báo
</button>
      </>
    );
  } else {
    content = (
      <>
        <p className="muted">
          Bật thông báo để nhận lịch trực chính thức và lời nhắc đăng ký ngay
          trên điện thoại.
        </p>
       <button
  className="primary-btn"
  type="button"
  disabled={busy}
  style={{
    backgroundColor: '#ffffff',
    color: '#16a34a',
    border: '1px solid #16a34a',
    marginTop: '15px',
    width: 'auto',
    padding: '7px 16px',
    fontSize: '12px',
    borderRadius: '6px',
  }}
  onClick={enable}
>
  {busy ? 'Đang bật...' : 'Bật thông báo'}
</button>
      </>
    );
  }

  return (
    <>
      <button
        className="secondary-btn"
        type="button"
        title="Thông báo"
        aria-label="Thông báo"
        onClick={() => setOpen(true)}
      >
        🔔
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
            <h2>Thông báo</h2>

            {content}

                       {error && <div className="error-box">{error}</div>}

            <button
              className="secondary-btn"
              type="button"
              disabled={busy}
              style={{
                backgroundColor: '#10365d',
                color: '#ffffff',
                border: '1px solid #10365d',
                marginTop: '15px',
                marginLeft: '8px',
                width: 'auto',
                padding: '7px 16px',
                fontSize: '12px',
                borderRadius: '6px',
              }}
              onClick={() => {
                setOpen(false);
                setError('');
              }}
            >
              Đóng
            </button>
          </div>
        </div>
      )}
    </>
  );
}
