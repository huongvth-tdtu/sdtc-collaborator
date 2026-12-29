import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import ManageAccounts from './ManageAccounts';
import ChangePassword from './ChangePassword';
import PushButton from './PushButton';
import WeekOff from './WeekOff';
import Report from './Report';
import './App.css';
import './theme.css';

type Profile = {
  id: string;
  full_name: string;
  role: 'admin' | 'staff';
  active: boolean;
};

type Week = {
  id: string;
  start_date: string;
  end_date: string;
  registration_open: boolean;
  published: boolean;
};

type Registration = {
  id: string;
  user_id: string;
  week_id: string;
  day_of_week: number;
  shift_id: number;
  status: 'pending' | 'approved';
};

type Attendance = {
  registration_id: string;
  status: string;
  check_in: string | null;
  check_out: string | null;
  is_late: boolean;
  note: string | null;
};

type SchedRow = {
  reg_id: string;
  user_id: string;
  full_name: string;
  day_of_week: number;
  shift_id: number;
  excused: boolean;
};

type Settings = {
  office_lat: number | null;
  office_lng: number | null;
  radius_m: number;
};

const days = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];

const shifts = [
  { id: 1, start: '07:30', end: '09:30' },
  { id: 2, start: '09:30', end: '11:30' },
  { id: 3, start: '13:00', end: '15:00' },
  { id: 4, start: '15:00', end: '17:00' },
];

const statusNames: Record<string, string> = {
  scheduled: 'Chưa điểm danh',
  working: 'Đang trực',
  completed: 'Hoàn thành',
  absent: 'Vắng mặt',
  excused: 'Nghỉ có phép',
};

function dateOf(date: string, offset = 0) {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

function displayDate(date: string, offset = 0) {
  return dateOf(date, offset).split('-').reverse().join('/');
}

function todayVN() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const get = (type: string) => parts.find((p) => p.type === type)?.value;

  return `${get('year')}-${get('month')}-${get('day')}`;
}

function displayTime(value: string | null | undefined) {
  if (!value) return '—';

  return new Date(value).toLocaleTimeString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getGPS(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Thiết bị không hỗ trợ GPS'));
      return;
    }

    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 20000,
      maximumAge: 0,
    });
  });
}

export default function App() {
  const [profile, setProfile] = useState<Profile | null>(null);

  const [profiles, setProfiles] = useState<Profile[]>([]);

  const [weeks, setWeeks] = useState<Week[]>([]);
  const [weekId, setWeekId] = useState('');

  const [regs, setRegs] = useState<Registration[]>([]);

  const [attendance, setAttendance] = useState<Attendance[]>([]);

  const [settings, setSettings] = useState<Settings | null>(null);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [tab, setTab] = useState('calendar');
  const [selected, setSelected] = useState<string[]>([]);

  const [adminSelected, setAdminSelected] = useState<string[]>([]);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [period, setPeriod] = useState('week');

  const [month, setMonth] = useState(todayVN().slice(0, 7));

  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [radius, setRadius] = useState('100');
  const [editing, setEditing] = useState(false);
  const [sched, setSched] = useState<SchedRow[]>([]);
  const [offIds, setOffIds] = useState<string[]>([]);
  const [offReason, setOffReason] = useState('');
  const [addUser, setAddUser] = useState('');
  const [addDay, setAddDay] = useState(1);
  const [addShifts, setAddShifts] = useState<number[]>([]);

  const isAdmin = profile?.role === 'admin';
  const week = weeks.find((w) => w.id === weekId);

  const weekRegs = regs.filter((r) => r.week_id === weekId);

  const approved = weekRegs.filter((r) => r.status === 'approved');

  const own = editing ? [] : weekRegs.filter((r) => r.user_id === profile?.id);
  const nowStamp = `${todayVN()} ${new Date().toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
  })}`;

  const nextShift = regs
    .filter((r) => r.user_id === profile?.id && isOfficial(r))
    .map((r) => ({
      r,
      s: shifts.find((x) => x.id === r.shift_id)!,
      date: getDate(r),
    }))
    .filter((x) => x.s && `${x.date} ${x.s.end}` > nowStamp)
    .sort((a, b) =>
      `${a.date} ${a.s.start}`.localeCompare(`${b.date} ${b.s.start}`)
    )[0];
  function getAttendance(id: string) {
    return attendance.find((a) => a.registration_id === id);
  }

  function getName(id: string) {
    return (
      profiles.find((p) => p.id === id)?.full_name ||
      profile?.full_name ||
      'CTV'
    );
  }

  function getDate(r: Registration) {
    const w = weeks.find((x) => x.id === r.week_id);
    return w ? dateOf(w.start_date, r.day_of_week - 1) : '';
  }

  function isOfficial(r: Registration) {
    return (
      r.status === 'approved' &&
      weeks.some((w) => w.id === r.week_id && w.published)
    );
  }

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');

    try {
      await action();
    } catch (e) {
      const err = e as { message?: string };
      setError(err.message || 'Có lỗi xảy ra');
    } finally {
      setBusy(false);
    }
  }

  async function loadProfile(id: string) {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', id)
      .single();

    if (error || !data || !data.active) {
      await supabase.auth.signOut();
      throw new Error('Tài khoản chưa được cấp quyền hoặc đã khóa');
    }

    setProfile(data as Profile);
  }

  useEffect(() => {
    async function init() {
      try {
        const { data, error } = await supabase.auth.getSession();

        if (error) throw error;

        if (data.session) {
          await loadProfile(data.session.user.id);
        }
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    }

    void init();
  }, []);

  async function loadAll(p = profile) {
    if (!p) return;

    const results = await Promise.all([
      supabase
        .from('weeks')
        .select('*')
        .order('start_date', { ascending: false }),

      supabase.from('registrations').select('*'),

      supabase.from('attendance').select('*'),

      supabase.from('profiles').select('*').order('full_name'),

      supabase.from('app_settings').select('*').eq('id', 1).single(),
    ]);

    for (const result of results) {
      if (result.error) throw result.error;
    }

    const list = (results[0].data || []) as Week[];

    setWeeks(list);

    setWeekId((old) =>
      list.some((w) => w.id === old) ? old : list[0]?.id || ''
    );

    setRegs((results[1].data || []) as Registration[]);

    setAttendance((results[2].data || []) as Attendance[]);

    setProfiles((results[3].data || []) as Profile[]);

    const cfg = results[4].data as Settings;
    setSettings(cfg);

    setLat(String(cfg.office_lat ?? ''));
    setLng(String(cfg.office_lng ?? ''));
    setRadius(String(cfg.radius_m));
  }

  useEffect(() => {
    async function loadSched() {
      const w = weeks.find((x) => x.id === weekId);
      if (!profile || profile.role === 'admin' || !w || !w.published) {
        setSched([]);
        return;
      }
      const { data, error } = await supabase.rpc('get_week_schedule', {
        p_week: weekId,
      });
      if (!error) setSched((data || []) as SchedRow[]);
    }
    loadSched();
  }, [weekId, weeks, attendance, profile]);

  useEffect(() => {
    if (profile) {
      void loadAll(profile).catch((e) => setError(e.message));
    }
  }, [profile]);

  useEffect(() => {
    setSelected([]);
    setAdminSelected([]);
  }, [weekId]);

  async function login(e: React.FormEvent) {
    e.preventDefault();

    await run(async () => {
      const name = username.trim().toLowerCase();

      if (!/^[a-z0-9._-]+$/.test(name)) {
        throw new Error('Tên tài khoản không hợp lệ');
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: `${name}@sdtc-collab.invalid`,
        password,
      });

      if (error || !data.user) {
        throw new Error('Sai tên tài khoản hoặc mật khẩu');
      }

      await loadProfile(data.user.id);
      setPassword('');
    });
  }

  async function logout() {
    await run(async () => {
      const { error } = await supabase.auth.signOut();

      if (error) throw error;

      setProfile(null);
      setProfiles([]);
      setRegs([]);
      setWeeks([]);
      setAttendance([]);
      setSettings(null);
      setSelected([]);
      setAdminSelected([]);
      setWeekId('');
      setTab('calendar');
      setPassword('');
    });
  }

  function toggle(id: string, admin = false) {
    const setter = admin ? setAdminSelected : setSelected;

    setter((old) =>
      old.includes(id) ? old.filter((x) => x !== id) : [...old, id]
    );
  }

  async function submit() {
    if (!profile || !week?.registration_open || week.published || own.length)
      return;

    await run(async () => {
      const { error } = await supabase.rpc('replace_my_registrations', {
        p_week: weekId,
        p_slots: selected,
      });

      if (error) throw error;

      setSelected([]);
      setEditing(false);
      await loadAll();
      setMessage('Đã lưu đăng ký lịch trực');
    });
  }

  async function approve(value: boolean) {
    if (!isAdmin || week?.published) return;

    await run(async () => {
      const { error } = await supabase
        .from('registrations')
        .update({
          status: value ? 'approved' : 'pending',
          approved_at: value ? new Date().toISOString() : null,
        })
        .eq('week_id', weekId)
        .in('id', adminSelected);

      if (error) throw error;

      setAdminSelected([]);
      await loadAll();
      setMessage(value ? 'Đã duyệt ca trực' : 'Đã thu hồi duyệt');
    });
  }

  async function publish() {
    if (!isAdmin || week?.published) return;

    if (!window.confirm(`Công bố ${approved.length} ca trực?`)) return;

    await run(async () => {
      const { error } = await supabase
        .from('weeks')
        .update({
          published: true,
          registration_open: false,
          published_at: new Date().toISOString(),
        })
        .eq('id', weekId);

      if (error) throw error;

      await loadAll();
      setMessage('Đã công bố lịch chính thức');
    });
  }

  async function changeOpen() {
    if (!isAdmin || !week || week.published) return;

    await run(async () => {
      const { error } = await supabase
        .from('weeks')
        .update({
          registration_open: !week.registration_open,
        })
        .eq('id', week.id);

      if (error) throw error;

      await loadAll();
    });
  }

  async function mark(id: string, action: 'in' | 'out') {
    await run(async () => {
      const gps = await getGPS();

      const { data, error } = await supabase.rpc('mark_attendance', {
        p_registration_id: id,
        p_action: action,
        p_lat: gps.coords.latitude,
        p_lng: gps.coords.longitude,
        p_accuracy: gps.coords.accuracy,
      });

      if (error) throw error;

      await loadAll();
      setMessage(String(data));
    });
  }

  async function sendOff() {
    if (!offIds.length) return;
    if (!offReason.trim()) {
      setError('Hãy ghi lý do báo vắng');
      return;
    }
    await run(async () => {
      const { error } = await supabase.rpc('request_day_off', {
        p_reg_ids: offIds,
        p_reason: offReason.trim(),
      });
      if (error) throw error;
      setOffIds([]);
      setOffReason('');
      await loadAll();
      setMessage('Đã báo vắng, admin sẽ nhận được thông báo');
    });
  }

  async function adminAdd() {
    if (!week || !addUser || !addShifts.length) return;
    await run(async () => {
      const { error } = await supabase.rpc('admin_add_registration', {
        p_week: week.id,
        p_user: addUser,
        p_day: addDay,
        p_shifts: addShifts,
      });
      if (error) throw error;
      setAddShifts([]);
      await loadAll();
      setMessage('Đã thêm CTV vào ca, CTV sẽ nhận được thông báo');
    });
  }

  async function adminMark(id: string, status: string) {
    if (!isAdmin || !profile) return;

    await run(async () => {
      const note = window.prompt('Ghi chú lý do điều chỉnh:');

      if (note === null) return;

      const { error } = await supabase.from('attendance').upsert(
        {
          registration_id: id,
          status,
          verified_by: profile.id,
          note,
        },
        {
          onConflict: 'registration_id',
        }
      );

      if (error) throw error;

      await loadAll();
      setMessage('Đã cập nhật điểm danh');
    });
  }

  async function locateOffice() {
    await run(async () => {
      const gps = await getGPS();
      setLat(String(gps.coords.latitude));
      setLng(String(gps.coords.longitude));
      setMessage('Đã lấy vị trí. Nhấn Lưu cấu hình để xác nhận.');
    });
  }

  async function saveSettings() {
    if (!isAdmin) return;

    await run(async () => {
      if (
        !lat.trim() ||
        !lng.trim() ||
        !Number.isFinite(Number(lat)) ||
        !Number.isFinite(Number(lng)) ||
        Math.abs(Number(lat)) > 90 ||
        Math.abs(Number(lng)) > 180 ||
        !Number.isInteger(Number(radius)) ||
        Number(radius) < 10 ||
        Number(radius) > 500
      ) {
        throw new Error('Thông số GPS không hợp lệ');
      }

      const { error } = await supabase
        .from('app_settings')
        .update({
          office_lat: Number(lat),
          office_lng: Number(lng),
          radius_m: Number(radius),
        })
        .eq('id', 1);

      if (error) throw error;

      await loadAll();
      setMessage('Đã lưu cấu hình GPS');
    });
  }

  const reportRegs = regs.filter(
    (r) =>
      isOfficial(r) &&
      (period === 'week' ? r.week_id === weekId : getDate(r).startsWith(month))
  );

  const reportPeople = isAdmin
    ? profiles.filter((p) => p.role === 'staff')
    : profile
    ? [profile]
    : [];

  const completedCount = reportRegs.filter(
    (r) => getAttendance(r.id)?.status === 'completed'
  ).length;

  const attendanceRegs = regs.filter(
    (r) =>
      isOfficial(r) &&
      (isAdmin
        ? r.week_id === weekId
        : r.user_id === profile?.id && getDate(r) === todayVN())
  );
  const attendanceCards = isAdmin
    ? attendanceRegs
        .slice()
        .sort(
          (x, y) =>
            getDate(x).localeCompare(getDate(y)) ||
            x.shift_id - y.shift_id ||
            getName(x.user_id).localeCompare(getName(y.user_id), 'vi')
        )
    : attendanceRegs
        .slice()
        .sort((x, y) => x.shift_id - y.shift_id)
        .slice(0, 1);
  if (loading) {
    return <div className="login-page">Đang tải SDTC Collab+...</div>;
  }

  if (!profile) {
    return (
      <div className="login-page">
        <div className="login-card">
          <img
            src="/logo-collab.png"
            className="login-logo"
            alt="SDTC Collab+"
          />

          <h1>Chào mừng trở lại!</h1>
          <p className="muted">Hệ thống quản lý cộng tác viên</p>

          <form onSubmit={login}>
            <label>Tên tài khoản</label>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoComplete="username"
              placeholder="Nhập tên tài khoản"
            />

            <label>Mật khẩu</label>
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
              placeholder="Nhập mật khẩu"
            />

            <button
              type="button"
              className="secondary-btn"
              onClick={() => setShowPassword(!showPassword)}
            >
              {showPassword ? 'Ẩn' : 'Hiện'} mật khẩu
            </button>

            {error && <div className="error-box">{error}</div>}

            <button className="primary-btn full" disabled={busy}>
              {busy ? 'Đang đăng nhập...' : 'Đăng nhập'}
            </button>
          </form>

          <p className="muted">Quên mật khẩu? Liên hệ Admin SDTC.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="header">
        <img src="/logo-collab.png" className="brand-logo" alt="SDTC Collab+" />

        <div className="account">
          <div>
            <strong>{profile.full_name}</strong>
            <small>{isAdmin ? 'Quản trị viên' : 'CTV'}</small>
          </div>
          <ChangePassword />
          <PushButton />
          <button className="secondary-btn" onClick={logout} disabled={busy}>
            Đăng xuất
          </button>
        </div>
      </header>

      <nav className="navigation">
        {[
          ['calendar', 'Lịch trực'],
          ['attendance', 'Điểm danh'],
          ['report', 'Thống kê'],
          ...(isAdmin
            ? [
                ['payroll', 'Báo cáo'],
                ['settings', 'Cài đặt'],
              ]
            : []),
    ].map(([id, name]) => (
          <button
            key={id}
            disabled={busy}
            className={tab === id ? 'active' : ''}
            onClick={() => setTab(id)}
          >
            {name}
          </button>
        ))}
      </nav>

      <main>
        <div className="page-heading">
          <div>
            <h1>
              {
                {
                  calendar: isAdmin ? 'Quản lý lịch trực' : 'Lịch trực của tôi',
                  attendance: 'Điểm danh GPS',
                  report: 'Thống kê ca trực',
                  settings: 'Cài đặt hệ thống',
                  payroll: 'Báo cáo giờ làm',
                }[tab]
              }
            </h1>

            <p className="muted">SDTC Collab+</p>
          </div>

          <button
            className="secondary-btn"
            disabled={busy}
            onClick={() => run(() => loadAll())}
          >
            ↻ Làm mới
          </button>
        </div>

        {error && <div className="error-box">{error}</div>}

        {message && <div className="success-box">{message}</div>}

        {tab !== 'settings' && tab !== 'payroll' && (
      <section className="panel week-panel">
            <div>
              <label>Tuần làm việc</label>
              <select
                value={weekId}
                disabled={busy}
                onChange={(e) => setWeekId(e.target.value)}
              >
                {!weeks.length && <option value="">Chưa có tuần</option>}

                {weeks.map((w) => (
                  <option key={w.id} value={w.id}>
                    {displayDate(w.start_date)}
                    {' – '}
                    {displayDate(w.end_date)}
                  </option>
                ))}
              </select>
            </div>

            {week && (
              <span className="status">
                {week.published
                  ? 'Đã công bố'
                  : week.registration_open
                  ? 'Đang mở đăng ký'
                  : 'Đã đóng đăng ký'}
              </span>
            )}
          </section>
        )}

        {tab === 'calendar' && (
          <>
            <section className="panel">
              <h2>Lịch đăng ký hằng tuần</h2>
              <p className="muted">Mở: 17h thứ Sáu · Đóng: 17h thứ Bảy</p>
            </section>
                        {!isAdmin && nextShift && (
              <div className="next-card">
                <small>Ca tiếp theo của bạn</small>
                <h2>
                  {days[nextShift.r.day_of_week - 1]} ·{' '}
                  {displayDate(nextShift.date).slice(0, 5)}
                </h2>
                <div className="big">
                  {nextShift.s.start} – {nextShift.s.end}
                </div>
                <div className="sub">
                  Ca {nextShift.s.id} · vào tab Điểm danh để check-in
                </div>
              </div>
            )}  
            {week && (
              <WeekOff
                weekId={week.id}
                open={week.registration_open}
                published={week.published}
                isAdmin={isAdmin}
                registered={own.length > 0}
                userId={profile?.id ?? ''}
              />
            )}
            
            {week && (
              <section className="panel">
                <div className="page-heading">
                  <h2>
                    {week.published
                      ? 'Lịch chính thức'
                      : isAdmin
                      ? 'Duyệt lịch trực'
                      : 'Đăng ký ca trực'}
                  </h2>

                  {isAdmin && !week.published && (
                    <button
                      className="secondary-btn"
                      disabled={busy}
                      onClick={changeOpen}
                    >
                      {week.registration_open
                        ? 'Đóng đăng ký'
                        : 'Mở lại đăng ký'}
                    </button>
                  )}
                </div>

                <div className="calendar-wrap">
                  <div className="calendar">
                    <div className="calendar-head">CA TRỰC</div>

                    {days.map((d, i) => (
                      <div className="calendar-head" key={d}>
                        <strong>{d}</strong>
                        <small>
                          {displayDate(week.start_date, i).slice(0, 5)}
                        </small>
                      </div>
                    ))}

                    {shifts.map((s) => (
                      <div className="calendar-row" key={s.id}>
                        <div className="shift-label">
                          <strong>Ca {s.id}</strong>
                          <small>
                            {s.start} – {s.end}
                          </small>
                        </div>

                        {days.map((_, i) => {
                          const key = `${i + 1}-${s.id}`;

                          const items = weekRegs.filter(
                            (r) =>
                              r.day_of_week === i + 1 &&
                              r.shift_id === s.id &&
                              (!week.published || r.status === 'approved')
                          );

                          if (isAdmin) {
                            return (
                              <div className="cell" key={key}>
                                {items.map((r) => {
                                  const off =
                                    week.published &&
                                    getAttendance(r.id)?.status === 'excused';
                                  return (
                                  <button
                                    key={r.id}
                                    title={off ? getAttendance(r.id)?.note ?? '' : undefined}
                                    style={
                                      off
                                        ? {
                                            background: '#fde8e8',
                                            color: '#b42318',
                                            textDecoration: 'line-through',
                                          }
                                        : undefined
                                    }
                                    disabled={busy || week.published}
                                    className={`tag ${
                                      week.published
                                        ? 'official'
                                        : adminSelected.includes(r.id)
                                        ? 'chosen'
                                        : r.status === 'approved'
                                        ? 'approved'
                                        : 'pending'
                                    }`}
                                    onClick={() => toggle(r.id, true)}
                                  >
                                    {off
                                      ? '✗ '
                                      : r.status === 'approved'
                                      ? '✓ '
                                      : ''}
                                    {getName(r.user_id)}
                                    {off ? ' (xin nghỉ)' : ''}
                                  </button>
                                  );
                                })}
                              </div>
                            );
                          }

                          if (week.published) {
                            const rows = sched.filter(
                              (x) =>
                                x.day_of_week === i + 1 && x.shift_id === s.id
                            );
                            const date = dateOf(week.start_date, i);
                            return (
                              <div className="cell" key={key}>
                                {rows.map((x) => {
                                  if (x.user_id !== profile.id) {
                                    return (
                                      <button
                                        key={x.reg_id}
                                        disabled
                                        className="tag official"
                                        style={
                                          x.excused
                                            ? { textDecoration: 'line-through' }
                                            : undefined
                                        }
                                      >
                                        {x.full_name}
                                      </button>
                                    );
                                  }
                                  const att = getAttendance(x.reg_id);
                                  const canOff =
                                    !x.excused &&
                                    date >= todayVN() &&
                                    (!att || att.status === 'scheduled');
                                  return (
                                    <button
                                      key={x.reg_id}
                                      disabled={busy || !canOff}
                                      className={`tag ${
                                        x.excused
                                          ? 'pending'
                                          : offIds.includes(x.reg_id)
                                          ? 'chosen'
                                          : 'approved'
                                      }`}
                                      onClick={() =>
                                        setOffIds((old) =>
                                          old.includes(x.reg_id)
                                            ? old.filter((v) => v !== x.reg_id)
                                            : [...old, x.reg_id]
                                        )
                                      }
                                    >
                                      {x.excused
                                        ? 'Đã báo vắng'
                                        : offIds.includes(x.reg_id)
                                        ? '✓ Chọn nghỉ'
                                        : `✓ ${x.full_name} (bạn)`}
                                    </button>
                                  );
                                })}
                              </div>
                            );
                          }

                          const item = editing
                            ? undefined
                            : items.find((r) => r.user_id === profile.id);
                       

                          return (
                            <button
                              key={key}
                              disabled={
                                busy ||
                                week.published ||
                                !week.registration_open ||
                                own.length > 0
                              }
                              className={`cell shift-cell ${
                                item
                                  ? week.published
                                    ? 'official'
                                    : item.status === 'approved'
                                    ? 'approved'
                                    : 'pending'
                                  : selected.includes(key)
                                  ? 'chosen'
                                  : ''
                              }`}
                              onClick={() => toggle(key)}
                            >
                              {item
                                ? week.published
                                  ? '✓ Chính thức'
                                  : item.status === 'approved'
                                  ? '✓ Đã duyệt'
                                  : 'Chờ duyệt'
                                : week.published ||
                                  own.length ||
                                  !week.registration_open
                                ? ''
                                : selected.includes(key)
                                ? '✓ Đã chọn'
                                : '+'}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>

                {!isAdmin && week.published && (
                  <div style={{ marginTop: 12 }}>
                    {!offIds.length ? (
                      <p className="muted">
                        Cần nghỉ? Bấm vào một hoặc nhiều ca của bạn (có chữ
                        "bạn") để báo vắng.
                      </p>
                    ) : (
                      <div className="info">
                        Báo vắng <strong>{offIds.length} ca</strong>:
                        <div style={{ marginTop: 4 }}>
                          {offIds
                            .map((id) => sched.find((x) => x.reg_id === id))
                            .filter((x): x is SchedRow => !!x)
                            .sort((p, q) =>
                              `${p.day_of_week}${p.shift_id}`.localeCompare(
                                `${q.day_of_week}${q.shift_id}`
                              )
                            )
                            .map((x) => (
                              <div key={x.reg_id}>
                                {days[x.day_of_week - 1]}{' '}
                                {displayDate(week.start_date, x.day_of_week - 1).slice(0, 5)}{' '}
                                · Ca {x.shift_id}
                              </div>
                            ))}
                        </div>
                        <input
                          style={{ marginTop: 8 }}
                          value={offReason}
                          maxLength={300}
                          placeholder="Lý do báo vắng (bắt buộc)"
                          onChange={(e) => setOffReason(e.target.value)}
                        />
                        <div style={{ marginTop: 8, display: 'flex', gap: 8 }}>
                          <button
                            className="primary-btn"
                            disabled={busy}
                            onClick={sendOff}
                          >
                            {busy ? 'Đang gửi...' : 'Gửi báo vắng'}
                          </button>
                          <button
                            className="secondary-btn"
                            disabled={busy}
                            onClick={() => {
                              setOffIds([]);
                              setOffReason('');
                            }}
                          >
                            Hủy
                          </button>
                        </div>
                      </div>
                    )}
                    <p className="muted" style={{ marginTop: 8 }}>
                      Chưa có tên trong lịch? Nhắn admin để được thêm vào ca.
                    </p>
                  </div>
                )}

                {isAdmin && (week.published || !week.registration_open) && (
                  <details style={{ marginTop: 12 }}>
                    <summary style={{ cursor: 'pointer', fontWeight: 700 }}>
                      Thêm CTV vào ca (đăng ký trễ)
                    </summary>
                    <div style={{ marginTop: 8, display: 'grid', gap: 8 }}>
                      <select
                        value={addUser}
                        onChange={(e) => setAddUser(e.target.value)}
                      >
                        <option value="">Chọn CTV</option>
                        {profiles
                          .filter((p) => p.role === 'staff' && p.active)
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.full_name}
                            </option>
                          ))}
                      </select>

                      <select
                        value={addDay}
                        onChange={(e) => setAddDay(Number(e.target.value))}
                      >
                        {days.map((d, i) => (
                          <option key={d} value={i + 1}>
                            {d} · {displayDate(week.start_date, i).slice(0, 5)}
                          </option>
                        ))}
                      </select>

                      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                        {shifts.map((s) => (
                          <label
                            key={s.id}
                            style={{ display: 'flex', gap: 6, alignItems: 'center' }}
                          >
                            <input
                              type="checkbox"
                              style={{ width: 'auto' }}
                              checked={addShifts.includes(s.id)}
                              onChange={() =>
                                setAddShifts((old) =>
                                  old.includes(s.id)
                                    ? old.filter((v) => v !== s.id)
                                    : [...old, s.id]
                                )
                              }
                            />
                            Ca {s.id} ({s.start}–{s.end})
                          </label>
                        ))}
                      </div>

                      <button
                        className="primary-btn"
                        disabled={busy || !addUser || !addShifts.length}
                        onClick={adminAdd}
                      >
                        Thêm vào ca
                      </button>
                    </div>
                  </details>
                )}

                {!week.published && isAdmin && (
                  <div className="actions">
                    <button
                      className="secondary-btn"
                      disabled={busy}
                      onClick={() => setAdminSelected([])}
                    >
                      Bỏ chọn
                    </button>

                    <button
                      className="secondary-btn"
                      disabled={busy || !adminSelected.length}
                      onClick={() => approve(false)}
                    >
                      Thu hồi duyệt
                    </button>

                    <button
                      className="primary-btn"
                      disabled={busy || !adminSelected.length}
                      onClick={() => approve(true)}
                    >
                      Duyệt {adminSelected.length} ca
                    </button>

                    <button
                      className="primary-btn"
                      disabled={
                        busy ||
                        !approved.length ||
                        adminSelected.length > 0 ||
                        week.registration_open
                      }
                      onClick={publish}
                    >
                      Công bố lịch
                    </button>
                  </div>
                )}

                {!isAdmin && !week.published && (
                  <div className="actions">
                    {own.length > 0 ? (
                      <>
                        <p className="muted">Đã đăng ký {own.length} ca</p>
                        {week.registration_open && (
                          <button
                            className="secondary-btn"
                            disabled={busy}
                            onClick={() => {
                              setSelected(
                                own.map((r) => `${r.day_of_week}-${r.shift_id}`)
                              );
                              setEditing(true);
                            }}
                          >
                            Sửa đăng ký
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        <button
                          className="primary-btn"
                          disabled={
                            busy ||
                            (!selected.length && !editing) ||
                            !week.registration_open
                          }
                          onClick={submit}
                        >
                          {editing ? 'Lưu thay đổi' : 'Xác nhận'} {selected.length} ca
                        </button>
                        {editing && (
                          <button
                            className="secondary-btn"
                            disabled={busy}
                            onClick={() => {
                              setEditing(false);
                              setSelected([]);
                            }}
                          >
                            Hủy
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </section>
            )}
          </>
        )}

        {tab === 'attendance' && (
          <section className="panel">
            <h2>{isAdmin ? 'Quản lý ca trực thực tế' : 'Ca trực hôm nay'}</h2>

            <p className="muted">
              {isAdmin
                ? 'Kiểm tra và xác nhận điểm danh'
                : displayDate(todayVN())}
            </p>

            {!attendanceRegs.length && (
              <div className="empty">Không có ca trực chính thức</div>
            )}

            {isAdmin &&
              Array.from(new Set(attendanceCards.map((r) => getDate(r)))).map(
                (d) => {
                  const dayRegs = attendanceCards.filter(
                    (r) => getDate(r) === d
                  );
                  return (
                    <details
                      key={d}
                      open={d === todayVN()}
                      style={{ borderTop: '1px solid #dfe6ef' }}
                    >
                      <summary
                        style={{
                          cursor: 'pointer',
                          padding: '12px 0',
                          fontWeight: 700,
                        }}
                      >
                        {displayDate(d)}{' '}
                        <span className="muted" style={{ fontWeight: 400 }}>
                          · {dayRegs.length} ca
                        </span>
                      </summary>

                      {dayRegs.map((r) => {
                        const a = getAttendance(r.id);
                        const s = shifts.find((x) => x.id === r.shift_id)!;
                        const status = a?.status || 'scheduled';
                        return (
                          <details
                            key={r.id}
                            style={{
                              border: '1px solid #dfe6ef',
                              borderRadius: 12,
                              padding: '8px 12px',
                              marginBottom: 8,
                            }}
                          >
                            <summary
                              style={{
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                                flexWrap: 'wrap',
                              }}
                            >
                              <strong style={{ flex: '1 1 140px' }}>
                                {getName(r.user_id)}
                              </strong>
                              <small className="muted">
                                {s.start}–{s.end}
                              </small>
                              <span className={`status ${status}`}>
                                {statusNames[status]}
                              </span>
                            </summary>

                            <div className="time-grid" style={{ marginTop: 10 }}>
                              <div>
                                <small>Check-in</small>
                                <strong>{displayTime(a?.check_in)}</strong>
                              </div>
                              <div>
                                <small>Check-out</small>
                                <strong>{displayTime(a?.check_out)}</strong>
                              </div>
                            </div>

                            {a?.is_late && <p className="late">Đi trễ</p>}

                            <select
                              disabled={busy}
                              value={status}
                              onChange={(e) => adminMark(r.id, e.target.value)}
                            >
                              {Object.entries(statusNames).map(
                                ([key, value]) => (
                                  <option key={key} value={key}>
                                    {value}
                                  </option>
                                )
                              )}
                            </select>

                            {a?.note && <p className="muted">{a.note}</p>}
                          </details>
                        );
                      })}
                    </details>
                  );
                }
              )}

            <div className="attendance-grid">
              {(isAdmin ? [] : attendanceCards).map((r) => {
                const a = getAttendance(r.id);
                const s = shifts.find((x) => x.id === r.shift_id)!;
                const dayShifts = isAdmin
                  ? [s]
                  : attendanceRegs
                      .map((x) => shifts.find((y) => y.id === x.shift_id)!)
                      .sort((p, q) => p.id - q.id);
                const startT = dayShifts[0].start;
                const endT = dayShifts[dayShifts.length - 1].end;
                const status = a?.status || 'scheduled';

                return (
                  <article className="attendance-card" key={r.id}>
                    <div className="page-heading">
                      <strong>
                        {isAdmin
                          ? getName(r.user_id)
                          : `Ca ${dayShifts.map((x) => x.id).join(', ')}`}
                      </strong>

                      <span className={`status ${status}`}>
                        {statusNames[status]}
                      </span>
                    </div>

                    <h2>
                      {startT} – {endT}
                    </h2>

                    <p className="muted">{displayDate(getDate(r))}</p>

                    <div className="time-grid">
                      <div>
                        <small>Check-in</small>
                        <strong>{displayTime(a?.check_in)}</strong>
                      </div>

                      <div>
                        <small>Check-out</small>
                        <strong>{displayTime(a?.check_out)}</strong>
                      </div>
                    </div>

                    {a?.is_late && <p className="late">Đi trễ</p>}

                    {isAdmin ? (
                      <select
                        disabled={busy}
                        value={status}
                        onChange={(e) => adminMark(r.id, e.target.value)}
                      >
                        {Object.entries(statusNames).map(([key, value]) => (
                          <option key={key} value={key}>
                            {value}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          className="primary-btn"
                          style={{ flex: 1 }}
                          disabled={busy || status !== 'scheduled'}
                          onClick={() => mark(r.id, 'in')}
                        >
                          {busy && status === 'scheduled'
                            ? 'Đang xử lý...'
                            : 'GPS Check-in'}
                        </button>

                        <button
                          className="primary-btn"
                          style={{ flex: 1 }}
                          disabled={busy || status !== 'working'}
                          onClick={() => mark(r.id, 'out')}
                        >
                          {busy && status === 'working'
                            ? 'Đang xử lý...'
                            : 'GPS Check-out'}
                        </button>
                      </div>
                    )}

                    {a?.note && <p className="muted">{a.note}</p>}
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {tab === 'report' && (
          <>
            <section className="panel">
              <label>Thời gian thống kê</label>

              <select
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
              >
                <option value="week">Theo tuần</option>
                <option value="month">Theo tháng</option>
              </select>

              {period === 'month' && (
                <input
                  type="month"
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                />
              )}
            </section>

            <div className="stats-grid">
              <div className="stat">
                <small>Ca phân công</small>
                <strong>{reportRegs.length}</strong>
              </div>

              <div className="stat">
                <small>Ca hoàn thành</small>
                <strong>{completedCount}</strong>
              </div>

              <div className="stat">
                <small>Chưa hoàn thành</small>
                <strong>{reportRegs.length - completedCount}</strong>
              </div>

              <div className="stat">
                <small>Tỷ lệ hoàn thành</small>
                <strong>
                  {reportRegs.length
                    ? Math.round((completedCount / reportRegs.length) * 100)
                    : 0}
                  %
                </strong>
              </div>
            </div>

            <section className="panel">
              <h2>Chi tiết thống kê</h2>

              <div className="calendar-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Cộng tác viên</th>
                      <th>Phân công</th>
                      <th>Hoàn thành</th>
                      <th>Đi trễ</th>
                      <th>Vắng</th>
                      <th>Còn lại</th>
                    </tr>
                  </thead>

                  <tbody>
                    {reportPeople.map((p) => {
                      const list = reportRegs.filter((r) => r.user_id === p.id);

                      const count = (status: string) =>
                        list.filter(
                          (r) => getAttendance(r.id)?.status === status
                        ).length;

                      return (
                        <tr key={p.id}>
                          <td>{p.full_name}</td>
                          <td>{list.length}</td>
                          <td>{count('completed')}</td>
                          <td>
                            {
                              list.filter((r) => getAttendance(r.id)?.is_late)
                                .length
                            }
                          </td>
                          <td>{count('absent')}</td>
                          <td>
                            {list.length - count('completed') - count('absent')}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
{tab === 'payroll' && isAdmin && <Report />}
        {tab === 'settings' && isAdmin && (
          <section className="panel">
            <details>
            <summary style={{ cursor: 'pointer', fontSize: 18, fontWeight: 700 }}>
              Cấu hình điểm danh GPS (bấm để mở)
            </summary>

            <p className="muted">
              {settings?.office_lat != null && settings?.office_lng != null
                ? 'Đã thiết lập vị trí văn phòng'
                : 'Chưa thiết lập vị trí văn phòng'}
            </p>

            <button
              className="secondary-btn"
              disabled={busy}
              onClick={locateOffice}
            >
              Lấy vị trí hiện tại
            </button>

            <label>Vĩ độ</label>
            <input value={lat} onChange={(e) => setLat(e.target.value)} />

            <label>Kinh độ</label>
            <input value={lng} onChange={(e) => setLng(e.target.value)} />

            <label>Bán kính điểm danh (mét)</label>
            <input
              type="number"
              value={radius}
              onChange={(e) => setRadius(e.target.value)}
            />

            <div className="info">
              Ngưỡng đi trễ: 5 phút
              <br />
              Check-in sớm: 15 phút
              <br />
              Múi giờ: Việt Nam
            </div>

            <button
              className="primary-btn"
              disabled={busy}
              onClick={saveSettings}
            >
              Lưu cấu hình
            </button>
               </details>
          </section>
        )}
              {tab === 'settings' && isAdmin && (
              <ManageAccounts onChanged={() => loadAll()} />
        )}
      </main>

      <footer>
        <strong>SDTC Collab+</strong>
        <p>Trung tâm Đào tạo Phát triển Xã hội</p>
        <p>Trường Đại học Tôn Đức Thắng</p>
      </footer>
    </div>
  );
}
