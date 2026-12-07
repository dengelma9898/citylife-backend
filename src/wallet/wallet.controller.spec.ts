import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Response } from 'express';
import { WalletController } from './wallet.controller';
import { WalletService } from './wallet.service';

describe('WalletController', () => {
  let controller: WalletController;
  const mockWalletService = {
    generatePersonalizedPassForUser: jest.fn(),
  };
  const createMockResponse = () =>
    ({
      set: jest.fn(),
      send: jest.fn(),
    }) as unknown as Response;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [WalletController],
      providers: [{ provide: WalletService, useValue: mockWalletService }],
    }).compile();
    controller = module.get(WalletController);
    jest.clearAllMocks();
  });

  it('rejects requests when authenticated user does not match userId param', async () => {
    const res = createMockResponse();
    await expect(
      controller.getPersonalizedPass('other-user', 'user-1', res),
    ).rejects.toThrow(ForbiddenException);
    expect(mockWalletService.generatePersonalizedPassForUser).not.toHaveBeenCalled();
  });

  it('rejects requests when authenticated user id is missing', async () => {
    const res = createMockResponse();
    await expect(controller.getPersonalizedPass(undefined, 'user-1', res)).rejects.toThrow(
      ForbiddenException,
    );
    expect(mockWalletService.generatePersonalizedPassForUser).not.toHaveBeenCalled();
  });

  it('sends the generated pkpass with Apple Wallet headers for the authenticated user', async () => {
    const passBuffer = Buffer.from('pkpass-data');
    mockWalletService.generatePersonalizedPassForUser.mockResolvedValue({
      customerId: 'NSP-user-1',
      passBuffer,
    });
    const res = createMockResponse();
    await controller.getPersonalizedPass('user-1', 'user-1', res);
    expect(mockWalletService.generatePersonalizedPassForUser).toHaveBeenCalledWith('user-1');
    expect(res.set).toHaveBeenCalledWith({
      'Content-Type': 'application/vnd.apple.pkpass',
      'Content-Disposition': 'attachment; filename=member-NSP-user-1.pkpass',
    });
    expect(res.send).toHaveBeenCalledWith(passBuffer);
  });

  it('propagates NotFoundException from WalletService', async () => {
    mockWalletService.generatePersonalizedPassForUser.mockRejectedValue(
      new NotFoundException('User not found'),
    );
    const res = createMockResponse();
    await expect(controller.getPersonalizedPass('user-1', 'user-1', res)).rejects.toThrow(
      NotFoundException,
    );
  });
});
