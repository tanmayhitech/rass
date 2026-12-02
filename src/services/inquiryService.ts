import { CustomerInquiry } from '../types';
import { authService } from './authService';

const STORAGE_KEY = 'rass_customer_inquiries';

class InquiryService {
  private inquiries: CustomerInquiry[] = [];
  private listeners: Array<(inquiries: CustomerInquiry[]) => void> = [];

  constructor() {
    this.loadFromStorage();
  }

  private loadFromStorage() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        this.inquiries = JSON.parse(saved);
      } else {
        this.inquiries = [];
      }
    } catch (e) {
      console.warn('[InquiryService] Failed to load inquiries from storage:', e);
      this.inquiries = [];
    }
  }

  public async syncWithCloud(): Promise<void> {
    if (typeof window === 'undefined' || !window.location?.host || !authService.isAuthenticated()) return;
    try {
      const headers = await authService.getAuthHeaders();
      const resp = await fetch('/api/catalog', {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'get_inquiries' }),
      });
      if (!resp.ok) return;
      const json = await resp.json().catch(() => null);
      if (json?.success && Array.isArray(json.inquiries)) {
        this.inquiries = json.inquiries;
        this.saveToStorage();
      }
    } catch (e) {
      console.warn('[InquiryService] Cloud sync failed:', e);
    }
  }

  private saveToStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.inquiries));
      this.notify();
    } catch (e) {
      console.warn('[InquiryService] Failed to save inquiries to storage:', e);
    }
  }

  public getInquiries(): CustomerInquiry[] {
    return [...this.inquiries];
  }

  public getUnreadCount(): number {
    return this.inquiries.filter((inq) => inq.status === 'unread').length;
  }

  public saveInquiry(data: {
    name: string;
    email: string;
    phone?: string;
    subject: string;
    message: string;
    source?: 'about_modal' | 'help_view' | 'contact_form';
  }): CustomerInquiry {
    const newInquiry: CustomerInquiry = {
      id: `INQ-${Date.now().toString(36).toUpperCase().slice(-4)}${Math.floor(100 + Math.random() * 900)}`,
      name: data.name,
      email: data.email,
      phone: data.phone || '',
      subject: data.subject || 'General Inquiry',
      message: data.message,
      createdAt: new Date().toISOString(),
      status: 'unread',
      source: data.source || 'contact_form'
    };

    this.inquiries = [newInquiry, ...this.inquiries];
    this.saveToStorage();

    if (typeof window !== 'undefined' && window.location?.host) {
      fetch('/api/catalog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'submit_inquiry', inquiry: newInquiry }),
      }).catch((e) => console.warn('[InquiryService] Cloud inquiry submit failed:', e));
    }
    return newInquiry;
  }

  public markAsRead(id: string): void {
    this.inquiries = this.inquiries.map((inq) =>
      inq.id === id ? { ...inq, status: 'read' as const } : inq
    );
    this.saveToStorage();
    if (typeof window !== 'undefined' && window.location?.host && authService.isAuthenticated()) {
      authService.getAuthHeaders()
        .then((headers) =>
          fetch('/api/catalog', {
            method: 'POST',
            headers,
            body: JSON.stringify({ action: 'update_inquiry', inquiryId: id, status: 'read' }),
          })
        )
        .catch(() => {});
    }
  }

  public markAsReplied(id: string): void {
    this.inquiries = this.inquiries.map((inq) =>
      inq.id === id ? { ...inq, status: 'replied' as const } : inq
    );
    this.saveToStorage();
    if (typeof window !== 'undefined' && window.location?.host && authService.isAuthenticated()) {
      authService.getAuthHeaders()
        .then((headers) =>
          fetch('/api/catalog', {
            method: 'POST',
            headers,
            body: JSON.stringify({ action: 'update_inquiry', inquiryId: id, status: 'replied' }),
          })
        )
        .catch(() => {});
    }
  }

  public deleteInquiry(id: string): void {
    this.inquiries = this.inquiries.filter((inq) => inq.id !== id);
    this.saveToStorage();
    if (typeof window !== 'undefined' && window.location?.host && authService.isAuthenticated()) {
      authService.getAuthHeaders()
        .then((headers) =>
          fetch('/api/catalog', {
            method: 'POST',
            headers,
            body: JSON.stringify({ action: 'delete_inquiry', inquiryId: id }),
          })
        )
        .catch(() => {});
    }
  }

  public subscribe(listener: (inquiries: CustomerInquiry[]) => void): () => void {
    this.listeners.push(listener);
    listener([...this.inquiries]);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify() {
    this.listeners.forEach((listener) => listener([...this.inquiries]));
  }
}

export const inquiryService = new InquiryService();
