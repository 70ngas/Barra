import {
  Sparkles, Music, Cpu, CalendarClock, CheckSquare, FileText,
  Calendar, Search, CloudSun, Timer, GitBranch, Gauge
} from 'lucide-react';

export const MODULES = {
  asistente: { label: 'Asistente', en: 'Assistant', icon: Sparkles, desc: 'Chat con IA o modo local' },
  musica: { label: 'Música', en: 'Music', icon: Music, desc: 'Control multimedia (SMTC)' },
  sistema: { label: 'Sistema', en: 'System', icon: Cpu, desc: 'CPU, memoria y GPU reales' },
  agenda: { label: 'Eventos', en: 'Events', icon: CalendarClock, desc: 'Agenda local e iCal' },
  tareas: { label: 'Tareas', en: 'Tasks', icon: CheckSquare, desc: 'Lista de pendientes' },
  notas: { label: 'Notas', en: 'Notes', icon: FileText, desc: 'Texto libre local' },
  calendario: { label: 'Calendario', en: 'Calendar', icon: Calendar, desc: 'Vista del mes' },
  buscador: { label: 'Buscador', en: 'Search', icon: Search, desc: 'Aplicaciones del sistema' },
  clima: { label: 'Clima', en: 'Weather', icon: CloudSun, desc: 'Tiempo en vivo con Open-Meteo' },
  pomodoro: { label: 'Enfoque', en: 'Focus', icon: Timer, desc: 'Pomodoro con avisos' },
  github: { label: 'GitHub', en: 'GitHub', icon: GitBranch, desc: 'Actividad pública reciente' },
  limites: { label: 'Cuotas IA', en: 'AI limits', icon: Gauge, desc: 'Límites reales de tu API' }
};

export const DEFAULT_WIDGETS = ['asistente', 'musica', 'sistema', 'agenda', 'tareas'];
