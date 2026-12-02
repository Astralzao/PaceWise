/**
 * Utilitários de data e hora locais sem desvio de fuso horário (UTC shift).
 * Garante que strings YYYY-MM-DD sejam interpretadas sempre no fuso local do navegador.
 */

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function formatDateToLocalYYYYMMDD(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function getLocalNowISO(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = pad2(now.getMonth() + 1);
  const day = pad2(now.getDate());
  const hours = pad2(now.getHours());
  const minutes = pad2(now.getMinutes());
  const seconds = pad2(now.getSeconds());
  return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}`;
}

export function getLocalTodayDateString(): string {
  return formatDateToLocalYYYYMMDD(new Date());
}

export function getLocalRelativeDateString(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return formatDateToLocalYYYYMMDD(d);
}

export function parseLocalDate(dateStr: string | null | undefined): Date | null {
  if (!dateStr) return null;
  if (dateStr.includes('T')) {
    const [datePart, timePart] = dateStr.split('T');
    const [y, m, d] = datePart.split('-').map(Number);
    const [hh = 0, mm = 0, ss = 0] = (timePart || '').split(':').map(Number);
    if (!y || !m || !d) return null;
    return new Date(y, m - 1, d, hh, mm, ss);
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d, 23, 59, 59);
}

export function addDaysToLocalDateString(dateStr: string, offsetDays: number): string {
  const [y, m, d] = dateStr.split('T')[0].split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12, 0, 0);
  dt.setDate(dt.getDate() + offsetDays);
  return formatDateToLocalYYYYMMDD(dt);
}

export function getWeekDaysMondayToSunday(weekOffset = 0): {
  monday: string;
  sunday: string;
  days: {
    dateStr: string;
    dayOfWeek: number; // 1=Seg .. 6=Sáb, 0=Dom
    shortName: string;
    fullName: string;
    dayMonthLabel: string;
    isToday: boolean;
    isPast: boolean;
  }[];
} {
  const today = new Date();
  const todayStr = formatDateToLocalYYYYMMDD(today);
  const currentDay = today.getDay(); // 0=Dom, 1=Seg..6=Sáb
  const diffToMonday = (currentDay === 0 ? -6 : 1 - currentDay) + weekOffset * 7;

  const mondayDate = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() + diffToMonday,
    12,
    0,
    0
  );

  const SHORT_NAMES: Record<number, string> = {
    1: 'Seg',
    2: 'Ter',
    3: 'Qua',
    4: 'Qui',
    5: 'Sex',
    6: 'Sáb',
    0: 'Dom',
  };

  const FULL_NAMES: Record<number, string> = {
    1: 'Segunda-feira',
    2: 'Terça-feira',
    3: 'Quarta-feira',
    4: 'Quinta-feira',
    5: 'Sexta-feira',
    6: 'Sábado',
    0: 'Domingo',
  };

  const days = [];
  for (let i = 0; i < 7; i++) {
    const dt = new Date(mondayDate);
    dt.setDate(mondayDate.getDate() + i);
    const dateStr = formatDateToLocalYYYYMMDD(dt);
    const dow = dt.getDay();
    days.push({
      dateStr,
      dayOfWeek: dow,
      shortName: SHORT_NAMES[dow],
      fullName: FULL_NAMES[dow],
      dayMonthLabel: `${pad2(dt.getDate())}/${pad2(dt.getMonth() + 1)}`,
      isToday: dateStr === todayStr,
      isPast: dateStr < todayStr,
    });
  }

  return {
    monday: days[0].dateStr,
    sunday: days[6].dateStr,
    days,
  };
}

export function isTaskOverdue(dueDateStr: string | null | undefined, status: string): boolean {
  if (!dueDateStr || status === 'done') return false;
  const due = parseLocalDate(dueDateStr);
  if (!due) return false;
  const now = new Date();
  return due.getTime() < now.getTime();
}

export function isTaskDueWithin24h(dueDateStr: string | null | undefined, status: string): boolean {
  if (!dueDateStr || status === 'done') return false;
  const due = parseLocalDate(dueDateStr);
  if (!due) return false;
  const now = new Date();
  const diffMs = due.getTime() - now.getTime();
  return diffMs >= 0 && diffMs <= 24 * 60 * 60 * 1000;
}

export function formatLocalDateShort(dateStr: string | null | undefined): string {
  if (!dateStr) return 'Sem prazo';
  const datePart = dateStr.split('T')[0];
  const [y, m, d] = datePart.split('-').map(Number);
  if (!y || !m || !d) return dateStr;

  const todayStr = getLocalTodayDateString();
  const tomorrowStr = getLocalRelativeDateString(1);
  const yesterdayStr = getLocalRelativeDateString(-1);

  if (datePart === todayStr) return 'Hoje';
  if (datePart === tomorrowStr) return 'Amanhã';
  if (datePart === yesterdayStr) return 'Ontem';

  return `${pad2(d)}/${pad2(m)}/${y}`;
}

export function formatMinutesHuman(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || isNaN(minutes)) return '0 min';
  const rounded = Math.max(0, Math.round(minutes));
  if (rounded < 60) return `${rounded} min`;
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}min`;
}

export function getGreetingByLocalTime(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'Bom dia';
  if (hour >= 12 && hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

export function getCurrentWeekBoundsLocal(): { monday: string; sunday: string } {
  const week = getWeekDaysMondayToSunday(0);
  return { monday: week.monday, sunday: week.sunday };
}

export function timeStringToMinutes(timeStr: string): number {
  const [hh = 0, mm = 0] = (timeStr || '00:00').split(':').map(Number);
  return hh * 60 + mm;
}

/**
 * Verifica se um intervalo de horário [startTime, endTime] conflita com o horário de descanso configurado.
 */
export function checkRestHourOverlap(
  startTime: string,
  endTime: string,
  restStartHour: string,
  restEndHour: string,
  eveningCutoffHour: string
): { hasOverlap: boolean; reason: string } {
  const startMin = timeStringToMinutes(startTime);
  const endMin = timeStringToMinutes(endTime);
  const restStartMin = timeStringToMinutes(restStartHour);
  const restEndMin = timeStringToMinutes(restEndHour);
  const cutoffMin = timeStringToMinutes(eveningCutoffHour);

  if (restEndMin > restStartMin && startMin < restEndMin && endMin > restStartMin) {
    return {
      hasOverlap: true,
      reason: `Conflita com seu intervalo de descanso (${restStartHour} às ${restEndHour}).`,
    };
  }

  if (cutoffMin > 0 && endMin > cutoffMin) {
    return {
      hasOverlap: true,
      reason: `Ultrapassa seu horário limite de encerramento (${eveningCutoffHour}).`,
    };
  }

  return { hasOverlap: false, reason: '' };
}
