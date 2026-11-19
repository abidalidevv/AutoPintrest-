import { describe, it, expect } from 'vitest';
import { isPrivateIp, validateSafeUrl } from '../packages/integrations/src/ssrf-guard.js';

describe('SSRF Guard Security Defense', () => {
  it('correctly identifies private, loopback, and cloud metadata IPs', () => {
    // Loopback
    expect(isPrivateIp('127.0.0.1')).toBe(true);
    expect(isPrivateIp('127.255.0.1')).toBe(true);

    // RFC 1918 Class A
    expect(isPrivateIp('10.0.0.1')).toBe(true);
    expect(isPrivateIp('10.254.1.5')).toBe(true);

    // RFC 1918 Class B (172.16.0.0 - 172.31.255.255)
    expect(isPrivateIp('172.16.0.1')).toBe(true);
    expect(isPrivateIp('172.31.255.254')).toBe(true);
    expect(isPrivateIp('172.32.0.1')).toBe(false); // Public

    // RFC 1918 Class C
    expect(isPrivateIp('192.168.1.1')).toBe(true);
    expect(isPrivateIp('192.168.0.254')).toBe(true);

    // AWS/GCP/Azure Cloud Metadata Endpoint
    expect(isPrivateIp('169.254.169.254')).toBe(true);

    // IPv6 Loopback & Link-Local
    expect(isPrivateIp('::1')).toBe(true);
    expect(isPrivateIp('fe80::1')).toBe(true);

    // Public Internet IPs
    expect(isPrivateIp('8.8.8.8')).toBe(false);
    expect(isPrivateIp('1.1.1.1')).toBe(false);
    expect(isPrivateIp('142.250.190.46')).toBe(false);
  });

  it('rejects disallowed protocols (file://, ftp://, gopher://)', async () => {
    await expect(validateSafeUrl('file:///etc/passwd')).rejects.toThrow('Forbidden protocol');
    await expect(validateSafeUrl('ftp://ftp.example.com/file.txt')).rejects.toThrow('Forbidden protocol');
    await expect(validateSafeUrl('gopher://example.com')).rejects.toThrow('Forbidden protocol');
  });

  it('rejects URLs resolving directly to private IPs', async () => {
    await expect(validateSafeUrl('http://127.0.0.1:8080/admin')).rejects.toThrow('private or loopback IP');
    await expect(validateSafeUrl('http://169.254.169.254/latest/meta-data/')).rejects.toThrow('private or loopback IP');
    await expect(validateSafeUrl('http://192.168.1.1/router')).rejects.toThrow('private or loopback IP');
  });
});
