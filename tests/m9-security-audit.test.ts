import dns from 'node:dns/promises';
import { describe, vi, it, expect } from 'vitest';
import { EncryptionService } from '../packages/shared/src/crypto.js';
import { validateSafeUrl, SSRFSecurityError } from '../packages/integrations/src/ssrf-guard.js';
import { AuthService } from '../apps/api/src/services/auth.service.js';
import { WebsitesService } from '../apps/api/src/services/websites.service.js';
import { CampaignsService } from '../apps/api/src/services/campaigns.service.js';

describe('Milestone M9: Security Audit & Hardening Verification', () => {
  describe('Cryptographic Standards (AES-256-GCM)', () => {
    const masterKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

    it('generates unique initialization vectors (IVs) for identical plaintexts', () => {
      const plaintext = 'pina_super_secret_pinterest_access_token_12345';
      const encrypted1 = EncryptionService.encrypt(plaintext, masterKey);
      const encrypted2 = EncryptionService.encrypt(plaintext, masterKey);

      expect(encrypted1.iv).not.toBe(encrypted2.iv);
      expect(encrypted1.ciphertext).not.toBe(encrypted2.ciphertext);
      expect(encrypted1.tag).toBeDefined();

      expect(EncryptionService.decrypt(encrypted1, masterKey)).toBe(plaintext);
      expect(EncryptionService.decrypt(encrypted2, masterKey)).toBe(plaintext);
    });

    it('fails decryption immediately if ciphertext or authentication tag is tampered with', () => {
      const plaintext = 'sensitive_oauth_refresh_token';
      const encrypted = EncryptionService.encrypt(plaintext, masterKey);

      // 1. Tamper with ciphertext
      const tamperedCiphertext = {
        ...encrypted,
        ciphertext: encrypted.ciphertext.slice(0, -2) + (encrypted.ciphertext.endsWith('ff') ? '00' : 'ff'),
      };
      expect(() => {
        EncryptionService.decrypt(tamperedCiphertext, masterKey);
      }).toThrow();

      // 2. Tamper with authentication tag
      const tamperedTag = {
        ...encrypted,
        tag: encrypted.tag.slice(0, -2) + (encrypted.tag.endsWith('00') ? 'ff' : '00'),
      };
      expect(() => {
        EncryptionService.decrypt(tamperedTag, masterKey);
      }).toThrow();
    });
  });

  describe('SSRF Protection Guard (OWASP Top 10 A10:2021)', () => {
    it('blocks cloud metadata IP addresses (AWS/GCP/Azure link-local)', async () => {
      const metadataUrls = [
        'http://169.254.169.254/latest/meta-data/',
        'http://169.254.169.254/computeMetadata/v1/',
        'http://169.254.169.254/metadata/instance',
      ];

      for (const url of metadataUrls) {
        await expect(validateSafeUrl(url)).rejects.toThrow(SSRFSecurityError);
      }
    });

    it('blocks private RFC 1918 IPv4 ranges and loopbacks', async () => {
      const privateUrls = [
        'http://127.0.0.1:8080/admin',
        'http://127.0.0.1',
        'http://10.0.0.1/internal-api',
        'http://172.16.0.5/secrets',
        'http://192.168.1.1/router',
        'http://localhost:3000',
      ];

      for (const url of privateUrls) {
        await expect(validateSafeUrl(url)).rejects.toThrow(SSRFSecurityError);
      }
    });

    it('blocks non-HTTP/HTTPS protocols', async () => {
      const forbiddenProtocols = [
        'file:///etc/passwd',
        'file:///C:/Windows/win.ini',
        'ftp://example.com/file.txt',
        'gopher://example.com:70/',
      ];

      for (const url of forbiddenProtocols) {
        await expect(validateSafeUrl(url)).rejects.toThrow(SSRFSecurityError);
      }
    });

    it('allows verified public domain URLs', async () => {
      const lookup = vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as any);
      try {
        const url = await validateSafeUrl('https://deliciouseats.com/recipe/apple-pie');
        expect(url.hostname).toBe('deliciouseats.com');
      } finally {
        lookup.mockRestore();
      }
    });
  });

  describe('Owner Authentication & Multi-Tenant Isolation', () => {
    let authService: AuthService;
    let websitesService: WebsitesService;
    let campaignsService: CampaignsService;

    it('enforces strict ownership isolation between distinct owners', async () => {
      const { PrismaService } = await import('../apps/api/src/common/prisma.service.js');
      const prisma = new PrismaService();
      await prisma.user.deleteMany({
        where: { email: { in: ['owner1@pinpilot.local', 'owner2@pinpilot.local'] } },
      });
      authService = new AuthService(prisma);
      websitesService = new WebsitesService(prisma);
      campaignsService = new CampaignsService(prisma);

      // Register two distinct owners
      const owner1 = await authService.registerUser('owner1@pinpilot.local', 'SecretPassword123!', 'Owner One');
      const owner2 = await authService.registerUser('owner2@pinpilot.local', 'SecretPassword456!', 'Owner Two');

      // Owner 1 creates a website and campaign
      const web1 = await websitesService.create(
        {
          domain: 'owner1-site.com',
          name: 'Owner 1 Recipes',
        },
        owner1.id
      );

      const camp1 = await campaignsService.create(
        {
          websiteId: web1.id,
          nicheId: 'niche_cooking_01',
          name: 'Owner 1 Summer Campaign',
        },
        owner1.id
      );

      // Owner 2 attempts to access Owner 1's website -> MUST BE REJECTED with ForbiddenException
      await expect(websitesService.findById(web1.id, owner2.id)).rejects.toThrow(
        /Access denied/i
      );

      // Owner 2 attempts to access Owner 1's campaign -> MUST BE REJECTED with ForbiddenException
      await expect(campaignsService.findById(camp1.id, owner2.id)).rejects.toThrow(
        /Access denied/i
      );

      // Owner 1 can access their own website and campaign
      const verifiedWeb = await websitesService.findById(web1.id, owner1.id);
      expect(verifiedWeb.id).toBe(web1.id);

      const verifiedCamp = await campaignsService.findById(camp1.id, owner1.id);
      expect(verifiedCamp.id).toBe(camp1.id);
    });
  });

  describe('Database Backup & Restore Checksum Integrity', () => {
    it('validates a legacy JSON export without claiming a database restore', async () => {
      const { DatabaseBackupService } = await import('../scripts/backup-restore.js');
      const { mkdtempSync } = await import('node:fs');
      const { tmpdir } = await import('node:os');
      const { join } = await import('node:path');
      const testDir = mkdtempSync(join(tmpdir(), 'pinpilot-export-'));
      const backupService = new DatabaseBackupService(testDir);

      const samplePayload = {
        users: [{ id: 'usr_abc', email: 'verified@pinpilot.local', role: 'OWNER' }],
        websites: [{ id: 'web_abc', domain: 'goodfood.org' }],
      };

      const { filePath, metadata } = backupService.createBackup(samplePayload);
      expect(metadata.checksumSha256).toBeDefined();
      expect(metadata.tables).toEqual(['users', 'websites']);
      expect(metadata.recordCount).toBe(2);

      expect(backupService.verifyExport(filePath)).toEqual({ valid: true, tables: 2, records: 2 });

      // Cleanup
      const { rmSync } = await import('node:fs');
      rmSync(testDir, { recursive: true, force: true });
    });
  });
});
