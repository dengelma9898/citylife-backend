import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PKPass } from 'passkit-generator';
import { WalletService } from './wallet.service';
import { UsersService } from '../users/users.service';

jest.mock('passkit-generator', () => ({
  PKPass: {
    from: jest.fn(),
  },
}));

describe('WalletService', () => {
  let service: WalletService;
  const mockUsersService = {
    getUserProfile: jest.fn(),
    update: jest.fn(),
  };
  const mockConfigService = {
    get: jest.fn(),
  };
  const configureValidCertificates = (): void => {
    const values: Record<string, string> = {
      WALLET_WWDR_CERT: Buffer.from('wwdr-cert').toString('base64'),
      WALLET_SIGNER_CERT: Buffer.from('signer-cert').toString('base64'),
      WALLET_SIGNER_KEY: Buffer.from('signer-key').toString('base64'),
      WALLET_KEY_PASSPHRASE: 'secret',
    };
    mockConfigService.get.mockImplementation((key: string) => values[key]);
  };
  const createMockPass = (buffer: Buffer) => ({
    type: '',
    primaryFields: [] as unknown[],
    secondaryFields: [] as unknown[],
    auxiliaryFields: [] as unknown[],
    languages: [] as string[],
    setBarcodes: jest.fn(),
    getAsBuffer: jest.fn().mockReturnValue(buffer),
  });

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WalletService,
        { provide: UsersService, useValue: mockUsersService },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();
    service = module.get(WalletService);
    jest.clearAllMocks();
  });

  it('throws NotFoundException when user profile does not exist', async () => {
    mockUsersService.getUserProfile.mockResolvedValue(null);
    await expect(service.generatePersonalizedPassForUser('user-1')).rejects.toThrow(
      NotFoundException,
    );
    expect(PKPass.from).not.toHaveBeenCalled();
  });

  it('throws NotFoundException when user profile has no name', async () => {
    mockUsersService.getUserProfile.mockResolvedValue({ id: 'user-1', name: '' });
    await expect(service.generatePersonalizedPassForUser('user-1')).rejects.toThrow(
      NotFoundException,
    );
    expect(PKPass.from).not.toHaveBeenCalled();
  });

  it('generates a personalized pass without updating profile when customerId and memberSince exist', async () => {
    configureValidCertificates();
    const expectedBuffer = Buffer.from('pkpass-bytes');
    const mockPass = createMockPass(expectedBuffer);
    (PKPass.from as jest.Mock).mockResolvedValue(mockPass);
    mockUsersService.getUserProfile.mockResolvedValue({
      name: 'Anna Muster',
      customerId: 'NSP-user-1',
      memberSince: '2025-03',
    });
    const result = await service.generatePersonalizedPassForUser('user-1');
    expect(result).toEqual({ customerId: 'NSP-user-1', passBuffer: expectedBuffer });
    expect(mockUsersService.update).not.toHaveBeenCalled();
    expect(mockPass.type).toBe('generic');
    expect(mockPass.primaryFields).toEqual([{ key: 'name', label: 'Name', value: 'Anna Muster' }]);
    expect(mockPass.secondaryFields).toEqual([
      { key: 'memberSince', label: 'Mitglied seit', value: '03.2025' },
    ]);
    expect(mockPass.setBarcodes).toHaveBeenCalledWith({
      message: 'NSP-user-1',
      format: 'PKBarcodeFormatQR',
      messageEncoding: 'iso-8859-1',
    });
  });

  it('provisions missing customerId and memberSince before generating the pass', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-07T10:00:00Z'));
    try {
      configureValidCertificates();
      const expectedBuffer = Buffer.from('pkpass-bytes');
      const mockPass = createMockPass(expectedBuffer);
      (PKPass.from as jest.Mock).mockResolvedValue(mockPass);
      mockUsersService.getUserProfile.mockResolvedValue({ name: 'Max Beispiel' });
      const result = await service.generatePersonalizedPassForUser('user-42');
      expect(mockUsersService.update).toHaveBeenCalledTimes(1);
      expect(mockUsersService.update).toHaveBeenCalledWith('user-42', {
        customerId: 'NSP-user-42',
        memberSince: '2026-12',
      });
      expect(result).toEqual({ customerId: 'NSP-user-42', passBuffer: expectedBuffer });
      expect(mockPass.secondaryFields).toEqual([
        { key: 'memberSince', label: 'Mitglied seit', value: '12.2026' },
      ]);
    } finally {
      jest.useRealTimers();
    }
  });

  it('throws an error when wallet certificate configuration is missing', async () => {
    mockConfigService.get.mockReturnValue(undefined);
    mockUsersService.getUserProfile.mockResolvedValue({
      name: 'Anna Muster',
      customerId: 'NSP-user-1',
      memberSince: '2025-03',
    });
    await expect(service.generatePersonalizedPassForUser('user-1')).rejects.toThrow(
      'Missing wallet certificate configuration',
    );
  });
});
