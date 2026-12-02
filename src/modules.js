import {
  Sparkles, Music, Cpu, CalendarClock, CheckSquare, FileText,
  Calendar, Search, CloudSun, Timer, GitBranch, Gauge
} from 'lucide-react';

export const MODULES = {
  asistente: { label: 'Asistente', en: 'Assistant', icon: Sparkles, desc: 'Chat con IA o modo local', descEn: 'Chat with AI or local mode' },
  musica: { label: 'Música', en: 'Music', icon: Music, desc: 'Control multimedia (SMTC)', descEn: 'Media control (SMTC)' },
  sistema: { label: 'Sistema', en: 'System', icon: Cpu, desc: 'CPU, memoria y GPU reales', descEn: 'Real CPU, memory and GPU' },
  agenda: { label: 'Eventos', en: 'Events', icon: CalendarClock, desc: 'Agenda local e iCal', descEn: 'Local and iCal agenda' },
  tareas: { label: 'Tareas', en: 'Tasks', icon: CheckSquare, desc: 'Lista de pendientes', descEn: 'To-do list' },
  notas: { label: 'Notas', en: 'Notes', icon: FileText, desc: 'Texto libre local', descEn: 'Free local text' },
  calendario: { label: 'Calendario', en: 'Calendar', icon: Calendar, desc: 'Vista del mes', descEn: 'Month view' },
  buscador: { label: 'Buscador', en: 'Search', icon: Search, desc: 'Aplicaciones del sistema', descEn: 'System applications' },
  clima: { label: 'Clima', en: 'Weather', icon: CloudSun, desc: 'Tiempo en vivo con Open-Meteo', descEn: 'Live weather with Open-Meteo' },
  pomodoro: { label: 'Enfoque', en: 'Focus', icon: Timer, desc: 'Pomodoro con avisos', descEn: 'Pomodoro with alerts' },
  github: { label: 'GitHub', en: 'GitHub', icon: GitBranch, desc: 'Actividad pública reciente', descEn: 'Recent public activity' },
  limites: { label: 'Cuotas IA', en: 'AI limits', icon: Gauge, desc: 'Límites reales de tu API', descEn: 'Real limits of your API' }
};

export const DEFAULT_WIDGETS = ['asistente', 'musica', 'sistema', 'agenda', 'tareas'];
