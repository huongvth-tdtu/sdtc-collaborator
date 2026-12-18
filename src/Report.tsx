import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import { saveBlob } from './xlsx';
import { buildTimesheet, type TimesheetPerson } from './timesheet';

type Row = {
  user_id: string;
  full_name: string;
  student_code: string | null;
  work_date: string;
  shift_id: number;
  check_in: string;
  check_out: string;
  minutes: number;
};

type Bonus = {
  id: string;
  user_id: string;
  work_date: string;
  start_time: string;
  end_time: string;
  note: string | null;
};

type Person = {
  id: string;
  full_name: string;
  student_code: string | null;
};

type Summary = {
  id: string;
  name: string;
  code: string;
  sys: number;
  bonus: number;
  days: { date: string; inT: string; outT: string; min: number; shifts: number[] }[];
  bonuses: Bonus[];
};

function toMin(t: string) {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

function fmt(min: number) {
  return `${Math.floor(min / 60)} giờ ${String(min % 60).padStart(2, '0')} phút`;
}

function dmy(d: string) {
  return d.split('-').reverse().join('/');
}

function hm(v: string) {
  return new Date(v).toLocaleTimeString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function tsvCell(v: string | number) {
  return String(v).replace(/[\t\r\n]+/g, ' ');
}

// Xuất UTF-16 có BOM, phân cách bằng Tab: Excel (mọi vùng/ngôn ngữ) mở ra đúng tiếng Việt.
function download(name: string, lines: (string | number)[][]) {
  const text = lines.map((l) => l.map(tsvCell).join('\t')).join('\r\n');
  const buf = new Uint16Array(text.length + 1);
  buf[0] = 0xfeff;
  for (let i = 0; i < text.length; i++) buf[i + 1] = text.charCodeAt(i);
  const blob = new Blob([buf], { type: 'text/csv;charset=utf-16le' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export default function Report() {
  const today = new Date().toLocaleDateString('sv-SE', {
    timeZone: 'Asia/Ho_Chi_Minh',
  });

  const [month, setMonth] = useState(today.slice(0, 7));
  const [rows, setRows] = useState<Row[]>([]);
  const [bonuses, setBonuses] = useState<Bonus[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [open, setOpen] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [bUser, setBUser] = useState('');
  const [bDate, setBDate] = useState(today);
  const [bFrom, setBFrom] = useState('18:00');
  const [bTo, setBTo] = useState('19:00');
  const [bNote, setBNote] = useState('');

  const load = useCallback(async () => {
    setError('');
    const [y, m] = month.split('-').map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();

    const [rep, bon, ppl] = await Promise.all([
      supabase.rpc('report_month', { p_month: `${month}-01` }),
      supabase
        .from('attendance_bonus')
        .select('id, user_id, work_date, start_time, end_time, note')
        .gte('work_date', `${month}-01`)
        .lte('work_date', `${month}-${String(last).padStart(2, '0')}`)
        .order('work_date'),
      supabase
        .from('profiles')
        .select('id, full_name, student_code')
        .eq('role', 'staff')
        .order('full_name'),
    ]);

    const err = rep.error || bon.error || ppl.error;
    if (err) {
      setError(err.message);
      return;
    }

    setRows((rep.data ?? []) as Row[]);
    setBonuses((bon.data ?? []) as Bonus[]);
    setPeople((ppl.data ?? []) as Person[]);
  }, [month]);

  useEffect(() => {
    setConfirming(false);
    setOpen('');
    void load();
  }, [load]);

  const list = useMemo(() => {
    const map = new Map<string, Summary>();

    const get = (id: string, name: string, code: string | null) => {
      let s = map.get(id);
      if (!s) {
        s = { id, name, code: code ?? '', sys: 0, bonus: 0, days: [], bonuses: [] };
        map.set(id, s);
      }
      return s;
    };

    for (const r of rows) {
      const s = get(r.user_id, r.full_name, r.student_code);
      s.sys += r.minutes;
      let d = s.days.find((x) => x.date === r.work_date);
      if (!d) {
        d = { date: r.work_date, inT: r.check_in, outT: r.check_out, min: 0, shifts: [] };
        s.days.push(d);
      }
      d.min += r.minutes;
      d.shifts.push(r.shift_id);
      if (r.check_in < d.inT) d.inT = r.check_in;
      if (r.check_out > d.outT) d.outT = r.check_out;
    }

    for (const b of bonuses) {
      const p = people.find((x) => x.id === b.user_id);
      const s = get(b.user_id, p?.full_name ?? '(đã xóa)', p?.student_code ?? '');
      s.bonus += toMin(b.end_time) - toMin(b.start_time);
      s.bonuses.push(b);
    }

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }, [rows, bonuses, people]);

  const totalAll = list.reduce((n, s) => n + s.sys + s.bonus, 0);

  async function addBonus() {
    if (busy) return;
    setError('');
    setNotice('');
    if (!bUser) return setError('Hãy chọn CTV');
    if (!bDate || !bFrom || !bTo) return setError('Hãy nhập đủ ngày và giờ');
    if (toMin(bTo) <= toMin(bFrom)) return setError('Giờ đến phải sau giờ từ');

    setBusy(true);
    try {
      const me = await supabase.auth.getUser();
      const { error: e } = await supabase.from('attendance_bonus').insert({
        user_id: bUser,
        work_date: bDate,
        start_time: bFrom,
        end_time: bTo,
        note: bNote.trim() || null,
        created_by: me.data.user?.id ?? null,
      });
      if (e) throw e;
      setBNote('');
      setNotice('Đã thêm giờ bù');
      await load();
    } catch (e) {
      setError((e as Error).message || 'Không thêm được giờ bù');
    } finally {
      setBusy(false);
    }
  }

  async function removeBonus(id: string) {
    if (busy || !window.confirm('Xóa khung giờ bù này?')) return;
    setBusy(true);
    setError('');
    try {
      const { error: e } = await supabase.from('attendance_bonus').delete().eq('id', id);
      if (e) throw e;
      await load();
    } catch (e) {
      setError((e as Error).message || 'Không xóa được');
    } finally {
      setBusy(false);
    }
  }

  function exportTimesheet() {
    const persons: TimesheetPerson[] = list.map((s) => {
      const days = s.days.map((d) => ({
        date: d.date,
        inT: hm(d.inT),
        outT: hm(d.outT),
        min: d.min,
        bonus: false,
      }));
      for (const b of s.bonuses) {
        const add = toMin(b.end_time) - toMin(b.start_time);
        const found = days.find((x) => x.date === b.work_date);
        if (found) {
          found.min += add;
          found.bonus = true;
        } else {
          days.push({
            date: b.work_date,
            inT: b.start_time.slice(0, 5),
            outT: b.end_time.slice(0, 5),
            min: add,
            bonus: true,
          });
        }
      }
      return { name: s.name, code: s.code, days };
    });
    saveBlob(`bang-truc-${month}.xlsx`, buildTimesheet(month, persons));
  }

  function exportSummary() {
    download(`bao-cao-tong-hop-${month}.csv`, [
      ['STT', 'Mã SV', 'Họ tên', 'Phút theo điểm danh', 'Phút giờ bù', 'Tổng phút', 'Tổng thời gian'],
      ...list.map((s, i) => [i + 1, s.code, s.name, s.sys, s.bonus, s.sys + s.bonus, fmt(s.sys + s.bonus)]),
    ]);
  }

  function exportDetail() {
    const out: (string | number)[][] = [
      ['Mã SV', 'Họ tên', 'Ngày', 'Loại', 'Giờ vào', 'Giờ ra', 'Ca', 'Phút', 'Ghi chú'],
    ];
    for (const s of list) {
      for (const d of s.days.sort((a, b) => a.date.localeCompare(b.date))) {
        out.push([s.code, s.name, dmy(d.date), 'Điểm danh', hm(d.inT), hm(d.outT), d.shifts.join('+'), d.min, '']);
      }
      for (const b of s.bonuses) {
        out.push([s.code, s.name, dmy(b.work_date), 'Giờ bù', b.start_time.slice(0, 5), b.end_time.slice(0, 5), '', toMin(b.end_time) - toMin(b.start_time), b.note ?? '']);
      }
    }
    download(`bao-cao-chi-tiet-${month}.csv`, out);
  }

  return (
    <>
      <section className="panel">
        <label style={{ marginTop: 0 }}>Tháng báo cáo</label>
        <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />

        <div className="stat-row" style={{ marginTop: 16, marginBottom: 0 }}>
          <div className="stat-tile">
            <b>{list.length}</b>
            <span>CTV có giờ làm</span>
          </div>
          <div className="stat-tile">
            <b>{Math.round((totalAll / 60) * 10) / 10}</b>
            <span>Tổng giờ trong tháng</span>
          </div>
        </div>

        <p className="muted" style={{ marginTop: 12 }}>
          Giờ làm = phần thời gian từ check-in đến check-out nằm trong các ca đã đăng ký. Nghỉ trưa và giờ ngoài ca không được tính. Giờ bù do admin thêm bên dưới.
        </p>

        {error && <div className="error-box">{error}</div>}
        {notice && <div className="success-box">{notice}</div>}
      </section>

      <section className="panel">
        <h2>Thêm khung giờ bù</h2>
        <label style={{ marginTop: 0 }}>CTV</label>
        <select value={bUser} onChange={(e) => setBUser(e.target.value)}>
          <option value="">-- Chọn CTV --</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>{p.full_name}</option>
          ))}
        </select>

        <label>Ngày bù</label>
        <input type="date" value={bDate} onChange={(e) => setBDate(e.target.value)} />

        <div style={{ display: 'flex', gap: 12 }}>
          <div style={{ flex: 1 }}>
            <label>Từ giờ</label>
            <input type="time" value={bFrom} onChange={(e) => setBFrom(e.target.value)} />
          </div>
          <div style={{ flex: 1 }}>
            <label>Đến giờ</label>
            <input type="time" value={bTo} onChange={(e) => setBTo(e.target.value)} />
          </div>
        </div>

        <label>Ghi chú</label>
        <input value={bNote} maxLength={200} onChange={(e) => setBNote(e.target.value)} placeholder="Ví dụ: trực bù buổi tối" />

        <button className="primary-btn full" type="button" disabled={busy} onClick={addBonus}>
          Thêm giờ bù
        </button>
      </section>

      <section className="panel">
        <h2>Giờ làm theo CTV</h2>
        {!list.length && <p className="muted">Tháng này chưa có dữ liệu điểm danh.</p>}

        {list.map((s) => (
          <div key={s.id} style={{ borderTop: '1px solid #dfe6ef', padding: '12px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span className="avatar">
                  {s.name.trim().split(/\s+/).slice(-2).map((w) => w[0]).join('').toUpperCase()}
                </span>
                <div>
                  <strong>{s.name}</strong>
                  <br />
                  <small className="muted">
                    Điểm danh {fmt(s.sys)}
                    {s.bonus ? ` · Bù ${fmt(s.bonus)}` : ''}
                  </small>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <strong>{fmt(s.sys + s.bonus)}</strong>
                <button className="secondary-btn" type="button" onClick={() => setOpen(open === s.id ? '' : s.id)}>
                  {open === s.id ? 'Ẩn' : 'Chi tiết'}
                </button>
              </div>
            </div>

            {open === s.id && (
              <div style={{ marginTop: 10, fontSize: 13 }}>
                {s.days.sort((a, b) => a.date.localeCompare(b.date)).map((d) => (
                  <p key={d.date} style={{ margin: '4px 0' }}>
                    {dmy(d.date)} · Ca {d.shifts.join(', ')} · {hm(d.inT)} – {hm(d.outT)} ·{' '}
                    <strong>{fmt(d.min)}</strong>
                  </p>
                ))}
                {s.bonuses.map((b) => (
                  <p key={b.id} style={{ margin: '4px 0', color: '#c4500a' }}>
                    {dmy(b.work_date)} · Giờ bù {b.start_time.slice(0, 5)} – {b.end_time.slice(0, 5)} ·{' '}
                    <strong>{fmt(toMin(b.end_time) - toMin(b.start_time))}</strong>
                    {b.note ? ` · ${b.note}` : ''}{' '}
                    <button className="secondary-btn" type="button" disabled={busy} onClick={() => removeBonus(b.id)}>
                      Xóa
                    </button>
                  </p>
                ))}
              </div>
            )}
          </div>
        ))}
      </section>

      <section className="panel">
        <h2>Xuất báo cáo</h2>
        {!confirming ? (
          <button className="primary-btn" type="button" disabled={!list.length} onClick={() => setConfirming(true)}>
            Xem lại và xác nhận
          </button>
        ) : (
          <>
            <div className="info">
              Tháng {month.split('-').reverse().join('/')}: <strong>{list.length} CTV</strong>, tổng{' '}
              <strong>{fmt(totalAll)}</strong>. Hãy kiểm tra kỹ giờ bù trước khi xuất.
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
              <button className="primary-btn" type="button" onClick={exportTimesheet}>
                Tải bảng trực (Excel)
              </button>
              <button className="secondary-btn" type="button" onClick={exportSummary}>
                Tải tổng hợp (CSV)
              </button>
              <button className="secondary-btn" type="button" onClick={exportDetail}>
                Tải chi tiết (CSV)
              </button>
              <button className="secondary-btn" type="button" onClick={() => setConfirming(false)}>
                Quay lại
              </button>
            </div>
          </>
        )}
      </section>
    </>
  );
}
