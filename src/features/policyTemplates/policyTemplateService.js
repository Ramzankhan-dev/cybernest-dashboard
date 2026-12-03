// Super Admin Policy Templates: reusable APK bundles assigned to organizations.

import { BASE_URL, authHeaders } from "../../services/apiClient";

async function request(token, method, path, body) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: authHeaders(token),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || "Request failed");
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export function getPolicyTemplates(token) {
  return request(token, "GET", "/api/policy-templates");
}

export function getPolicyTemplate(token, id) {
  return request(token, "GET", `/api/policy-templates/${id}`);
}

export function createPolicyTemplate(token, fields) {
  return request(token, "POST", "/api/policy-templates", fields);
}

export function updatePolicyTemplate(token, id, fields) {
  return request(token, "PUT", `/api/policy-templates/${id}`, fields);
}

// Throws an error with err.status === 409 and err.data.organizations when the
// template is still assigned to organizations.
export function deletePolicyTemplate(token, id) {
  return request(token, "DELETE", `/api/policy-templates/${id}`);
}

export function removeTemplateApp(token, templateId, appId) {
  return request(token, "DELETE", `/api/policy-templates/${templateId}/apps/${appId}`);
}

// Same multipart + XMLHttpRequest upload-progress approach as the
// Applications tab (fetch has no upload-progress API). The server reads the
// package name, version and size from the APK manifest.
export function uploadTemplateApk(token, templateId, file, onProgress) {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append("app_name", file.name.replace(/\.apk$/i, ""));
    formData.append("apk", file);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${BASE_URL}/api/policy-templates/${templateId}/apps`);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) resolve(data);
        else reject(new Error(data.error || "Failed to upload APK"));
      } catch (err) {
        reject(new Error("Failed to upload APK"));
      }
    };
    xhr.onerror = () => reject(new Error("Network error during upload"));
    xhr.ontimeout = () => reject(new Error("Upload timed out"));
    xhr.timeout = 10 * 60 * 1000;
    xhr.send(formData);
  });
}
