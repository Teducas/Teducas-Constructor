// Datos de cursos para las vistas de React (reutiliza lib/courses.js y lib/payments.js)
import { core, type User } from './core';

export type Course = { id: number; title: string; slug: string; subtitle: string; description: string; cover_media: number; price_cents: number; currency: string; level: string; status: string };
export type CourseView = Course & { cover_url: string; link: string; price_label: string; lessons: number; minutes: number };
export type Lesson = { id: number; course_id: number; title: string; content: string; video_url: string; attachment_media: number; duration_min: number; position: number; is_preview: number };
export type Order = { id: number; user_id: number; course_id: number; course_title: string; provider: string; provider_ref: string; amount_cents: number; currency: string; status: string; created: string };

const C = () => core().C;
const D = () => core().D;
export const LEVELS: Record<string, string> = { '': '', inicial: 'Nivel inicial', intermedio: 'Nivel intermedio', avanzado: 'Nivel avanzado' };

export const publishedCourses = (): Course[] => D().all("SELECT * FROM courses WHERE status = 'publish' ORDER BY created DESC");
export const courseBySlug = (slug: string): Course | undefined => D().get('SELECT * FROM courses WHERE slug = ?', slug);
export const courseById = (id: number): Course | undefined => D().get('SELECT * FROM courses WHERE id = ?', id);
export const view = (c: Course): CourseView => C().courseOut(c);
export const lessonsOf = (courseId: number): Lesson[] => C().lessonsOf(courseId);
export const lessonOf = (courseId: number, id: number): Lesson | undefined => D().get('SELECT * FROM lessons WHERE id = ? AND course_id = ?', id, courseId);
export const isEnrolled = (user: User | null, courseId: number): boolean => !!user && C().isEnrolled(user, courseId);
export const canManage = (user: User | null): boolean => !!user && C().canManage(user);
export const canAccessLesson = (user: User | null, c: Course, l: Lesson): boolean => C().canAccessLesson(user, c, l);
export const progress = (userId: number, courseId: number): { done: number; total: number; pct: number } => C().progress(userId, courseId);
export const doneLessonIds = (userId: number): Set<number> => new Set(D().all('SELECT lesson_id FROM lesson_progress WHERE user_id = ?', userId).map((r: { lesson_id: number }) => r.lesson_id));
export const isDone = (userId: number, lessonId: number): boolean => !!D().get('SELECT 1 FROM lesson_progress WHERE user_id = ? AND lesson_id = ?', userId, lessonId);
export const money = (cents: number, currency: string): string => C().money(cents, currency);
export const fmtDuration = (min: number): string => C().fmtDuration(min);
export const videoEmbed = (url: string): string => core().TB.videoEmbed(url);
export const mediaUrl = (id: number): string => core().U.mediaUrl(id);
export const providers = (): string[] => core().P.enabledProviders();
export const myCourses = (userId: number): Course[] => D().all('SELECT c.* FROM courses c JOIN enrollments e ON e.course_id = c.id WHERE e.user_id = ? ORDER BY e.created DESC', userId);
export const myOrders = (userId: number): Order[] => D().all('SELECT * FROM orders WHERE user_id = ? ORDER BY created DESC LIMIT 50', userId);
export const orderById = (id: number): Order | undefined => D().get('SELECT * FROM orders WHERE id = ?', id);

// Páginas de vuelta del pago: confirman el pedido con la pasarela si aún está pendiente
export async function confirmOrder(order: Order, query: Record<string, string>): Promise<Order> {
  if (order.status === 'pending' && (order.provider === 'stripe' || order.provider === 'square')) {
    try { if (await core().P.isPaid(order, query)) return C().fulfillOrder(order.id, 'Verificado al volver de la pasarela'); }
    catch (e) { console.error('[pago] verificación', (e as Error).message); }
  }
  return order;
}
export const cancelOrder = (id: number) => D().run("UPDATE orders SET status = 'failed', note = 'Cancelado por el comprador' WHERE id = ? AND status = 'pending'", id);
export const safeRedirect = (to: string | undefined, fallback: string) => (/^\/(?![/\\])/.test(to || '') ? (to as string) : fallback);
