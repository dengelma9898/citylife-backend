import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PKPass } from 'passkit-generator';
import * as path from 'path';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../users/users.service';
import { GeneratedWalletPass } from './wallet.interface';

interface PersonalizedPassData {
  customerId: string;
  userName: string;
  memberSince: string;
}

interface WalletCertificates {
  wwdr: Buffer;
  signerCert: Buffer;
  signerKey: Buffer;
  signerKeyPassphrase: string;
}

const PASS_BASE_PROPERTIES = {
  description: 'Nuernbergspots Mitgliedskarte',
  backgroundColor: '#000000',
  foregroundColor: '#FFFFFF',
  labelColor: '#FFFFFF',
  logoText: 'Nuernbergspots',
  formatVersion: 1,
  organizationName: 'Nuernbergspots',
  teamIdentifier: '4T9BXP692G',
  passTypeIdentifier: 'pass.de.dengelma.nuernbergspots',
} as const;

const PASS_BENEFITS_DESCRIPTION =
  'Lasse den Barcode bei teilnehmenden Unternehmen scannen und erhalte diverse Vorteile.';

/**
 * Generates personalized Apple Wallet passes for a user's City Pass.
 */
@Injectable()
export class WalletService {
  private readonly logger = new Logger(WalletService.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly usersService: UsersService,
  ) {}

  /**
   * Provisions missing City Pass metadata for a user and generates their signed `.pkpass`.
   */
  public async generatePersonalizedPassForUser(userId: string): Promise<GeneratedWalletPass> {
    const user = await this.usersService.getUserProfile(userId);
    if (!user || !user.name) {
      throw new NotFoundException('User not found');
    }
    const { customerId, memberSince } = await this.ensurePassMetadata(
      userId,
      user.customerId,
      user.memberSince,
    );
    const passBuffer = await this.generatePersonalizedPass({
      customerId,
      userName: user.name,
      memberSince,
    });
    return { customerId, passBuffer };
  }

  private async generatePersonalizedPass(data: PersonalizedPassData): Promise<Buffer> {
    this.logger.debug('Generating personalized wallet pass');
    try {
      const certificates = this.loadCertificates();
      const pass = await this.createPass(data, certificates);
      this.populatePassFields(pass, data);
      const passBuffer = pass.getAsBuffer();
      this.logger.debug('Personalized pass generated successfully');
      return passBuffer;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error('Error generating pass:', message);
      throw error;
    }
  }

  private async ensurePassMetadata(
    userId: string,
    existingCustomerId?: string,
    existingMemberSince?: string,
  ): Promise<{ customerId: string; memberSince: string }> {
    const updates: { customerId?: string; memberSince?: string } = {};
    const customerId = existingCustomerId ?? `NSP-${userId}`;
    if (!existingCustomerId) {
      updates.customerId = customerId;
    }
    const memberSince = existingMemberSince ?? this.formatCurrentYearMonth();
    if (!existingMemberSince) {
      updates.memberSince = memberSince;
    }
    if (Object.keys(updates).length > 0) {
      await this.usersService.update(userId, updates);
    }
    return { customerId, memberSince };
  }

  private formatCurrentYearMonth(): string {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }

  private loadCertificates(): WalletCertificates {
    const wwdrCertificate = this.configService.get<string>('WALLET_WWDR_CERT');
    const signerCertificate = this.configService.get<string>('WALLET_SIGNER_CERT');
    const signerKey = this.configService.get<string>('WALLET_SIGNER_KEY');
    const passphrase = this.configService.get<string>('WALLET_KEY_PASSPHRASE');
    if (!wwdrCertificate || !signerCertificate || !signerKey || !passphrase) {
      throw new Error('Missing wallet certificate configuration');
    }
    return {
      wwdr: Buffer.from(wwdrCertificate, 'base64'),
      signerCert: Buffer.from(signerCertificate, 'base64'),
      signerKey: Buffer.from(signerKey, 'base64'),
      signerKeyPassphrase: passphrase,
    };
  }

  private async createPass(
    data: PersonalizedPassData,
    certificates: WalletCertificates,
  ): Promise<PKPass> {
    const model = path.join(process.cwd(), 'pass-templates', 'nuernbergspots.pass');
    return PKPass.from(
      { model, certificates },
      { ...PASS_BASE_PROPERTIES, serialNumber: data.customerId },
    );
  }

  private populatePassFields(pass: PKPass, data: PersonalizedPassData): void {
    const [year, month] = data.memberSince.split('-');
    pass.type = 'generic';
    pass.languages.push('de-DE');
    pass.primaryFields.push({ key: 'name', label: 'Name', value: data.userName });
    pass.secondaryFields.push({
      key: 'memberSince',
      label: 'Mitglied seit',
      value: `${month}.${year}`,
    });
    pass.auxiliaryFields.push({
      key: 'description',
      label: 'Deine Benefits',
      value: PASS_BENEFITS_DESCRIPTION,
    });
    this.setPassBarcode(pass, data.customerId);
  }

  private setPassBarcode(pass: PKPass, customerId: string): void {
    pass.setBarcodes({
      message: customerId,
      format: 'PKBarcodeFormatQR',
      messageEncoding: 'iso-8859-1',
    });
  }
}
