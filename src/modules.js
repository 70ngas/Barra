import {
  Sparkles,
  Music,
  Cpu,
  CalendarClock,
  CheckSquare,
  FileText,
  Calendar,
  Search,
  CloudSun,
  Timer,
  GitBranch,
  Gauge
} from 'lucide-react';

export const MODULES = {
  asistente: { label: 'Asistente', icon: Sparkles, desc: 'Chat con IA o modo local' },
  musica: { label: 'Música', icon: Music, desc: 'Control multimedia (SMTC)' },
  sistema: { label: 'Sistema', icon: Cpu, desc: 'CPU, memoria y GPU reales' },
  agenda: { label: 'Eventos', icon: CalendarClock, desc: 'Agenda local e iCal' },
  tareas: { label: 'Tareas', icon: CheckSquare, desc: 'Lista de pendientes' },
  notas: { label: 'Notas', icon: FileText, desc: 'Texto libre local' },
  calendario: { label: 'Calendario', icon: Calendar, desc: 'Vista del mes' },
  buscador: { label: 'Buscador', icon: Search, desc: 'Aplicaciones del sistema' },
  clima: { label: 'Clima', icon: CloudSun, desc: 'Tiempo en vivo con Open-Meteo' },
  pomodoro: { label: 'Enfoque', icon: Timer, desc: 'Pomodoro con avisos de descanso' },
  github: { label: 'GitHub', icon: GitBranch, desc: 'Actividad pública reciente' },
  limites: { label: 'Cuotas IA', icon: Gauge, desc: 'Límites reales de tu API' }
};

export const DEFAULT_WIDGETS = ['asistente', 'musica', 'sistema', 'agenda', 'tareas'];
