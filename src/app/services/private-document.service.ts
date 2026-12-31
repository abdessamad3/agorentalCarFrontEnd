import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { defer, Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface PrivateDocumentScope { companyId: number; agencyId: number; }

/** Fetch private bytes through the normal authentication interceptors, never <img src=API>. */
@Injectable({ providedIn: 'root' })
export class PrivateDocumentService {
  constructor(private http: HttpClient) {}

  headers(scope?: PrivateDocumentScope): HttpHeaders {
    if (scope === undefined) return new HttpHeaders();
    if (!Number.isSafeInteger(scope.companyId) || scope.companyId < 1 ||
        !Number.isSafeInteger(scope.agencyId) || scope.agencyId < 1) {
      throw new Error('Invalid document workspace');
    }
    return new HttpHeaders({ 'X-Company-ID': String(scope.companyId), 'X-Agency-ID': String(scope.agencyId) });
  }

  fetch(path: string, scope?: PrivateDocumentScope): Observable<Blob> {
    return defer(() => {
      // Only server-relative, known private document endpoints. No external URL can receive JWTs.
      if (!/^\/api\/(?:client\/[1-9]\d*\/documents|expenses\/[1-9]\d*\/attachments|workspaces\/vehicle-financing\/[1-9]\d*\/documents|workspaces\/vehicles\/[1-9]\d*\/images)\/[1-9]\d*\/download(?:\?variant=display)?$/.test(path)) {
        throw new Error('Invalid private document URL');
      }
      const server = environment.apiUrl.replace(/\/api\/?$/, '');
      return this.http.get(server + path, { responseType: 'blob', headers: this.headers(scope) });
    });
  }
}
