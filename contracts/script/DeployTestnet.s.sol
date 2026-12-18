// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {MockPriceOracle} from "../src/MockPriceOracle.sol";
import {BasketFactory} from "../src/BasketFactory.sol";

interface IVm {
    function addr(uint256 privateKey) external pure returns (address);
    function envOr(string calldata name, uint256 defaultValue) external view returns (uint256);
    function envOr(string calldata name, address defaultValue) external view returns (address);
    function startBroadcast() external;
    function startBroadcast(uint256 privateKey) external;
    function stopBroadcast() external;
}

/// @title DeployTestnet
/// @notice Foundry deployment script for Robinhood Chain Testnet (Chain ID 46630).
/// @dev Zero external dependencies (no forge-std required).
/// Usage:
///   PRIVATE_KEY=0x... forge script script/DeployTestnet.s.sol:DeployTestnet \
///     --rpc-url robinhood_testnet --broadcast
contract DeployTestnet {
    address internal constant VM_ADDRESS = address(uint160(uint256(keccak256("hevm cheat code"))));
    IVm internal constant vm = IVm(VM_ADDRESS);

    uint256 public constant ROBINHOOD_TESTNET_CHAIN_ID = 46630;

    // Verified Robinhood Chain Testnet (46630) ERC-20 Stock Tokens & Settlement USDC
    address public constant AMZN = 0x5884aD2f920c162CFBbACc88C9C51AA75eC09E02;
    address public constant TSLA = 0xC9f9c86933092BbbfFF3CCb4b105A4A94bf3Bd4E;
    address public constant AMD = 0x71178BAc73cBeb415514eB542a8995b82669778d;
    address public constant PLTR = 0x1FBE1a0e43594b3455993B5dE5Fd0A7A266298d0;
    address public constant NFLX = 0x3b8262A63d25f0477c4DDE23F83cfe22Cb768C93;
    address public constant SPY = 0x8823b40A23387Df76E127744FFB38b26eB012A5c;
    address public constant USDC = 0xbf4479C07Dc6fdc6dAa764A0ccA06969e894275F;

    struct TestnetDeployment {
        address oracle;
        address factory;
        address vaultAi;
        address vaultTech;
        address vaultCore;
    }

    function run() external returns (TestnetDeployment memory deployed) {
        require(
            block.chainid == ROBINHOOD_TESTNET_CHAIN_ID || block.chainid == 31337,
            "DeployTestnet: wrong chainId"
        );

        uint256 pk = vm.envOr("PRIVATE_KEY", uint256(0));
        address deployer = pk != 0 ? vm.addr(pk) : msg.sender;
        address feeRecipient = vm.envOr("FEE_RECIPIENT", deployer);

        if (pk != 0) {
            vm.startBroadcast(pk);
        } else {
            vm.startBroadcast();
        }

        MockPriceOracle oracle = new MockPriceOracle(deployer);
        address[] memory assets = _seedPrices(oracle);

        BasketFactory factory = new BasketFactory(deployer, feeRecipient, address(oracle), USDC);
        factory.setApprovedTokensBatch(assets, true);

        (deployed.vaultAi, deployed.vaultTech, deployed.vaultCore) = _createDefaultBaskets(factory);
        deployed.oracle = address(oracle);
        deployed.factory = address(factory);

        vm.stopBroadcast();
    }

    function _seedPrices(MockPriceOracle oracle) internal returns (address[] memory assets) {
        assets = new address[](6);
        assets[0] = AMZN;
        assets[1] = TSLA;
        assets[2] = AMD;
        assets[3] = PLTR;
        assets[4] = NFLX;
        assets[5] = SPY;

        uint256[] memory prices = new uint256[](6);
        prices[0] = 228.40e18;
        prices[1] = 389.20e18;
        prices[2] = 162.85e18;
        prices[3] = 78.60e18;
        prices[4] = 912.50e18;
        prices[5] = 604.10e18;

        oracle.setPrices(assets, prices);
    }

    function _createDefaultBaskets(BasketFactory factory)
        internal
        returns (address vaultAi, address vaultTech, address vaultCore)
    {
        // 1. H-AI: AI & Compute Leaders (AMD 35%, PLTR 35%, TSLA 30%)
        address[] memory aiTokens = new address[](3);
        aiTokens[0] = AMD;
        aiTokens[1] = PLTR;
        aiTokens[2] = TSLA;
        uint16[] memory aiWeights = new uint16[](3);
        aiWeights[0] = 3500;
        aiWeights[1] = 3500;
        aiWeights[2] = 3000;
        vaultAi = factory.createBasket("AI & Compute Leaders", "H-AI", aiTokens, aiWeights, 25, 25, 15, 150);

        // 2. H-TECH: Mega-Cap Growth (AMZN 35%, NFLX 25%, TSLA 25%, AMD 15%)
        address[] memory techTokens = new address[](4);
        techTokens[0] = AMZN;
        techTokens[1] = NFLX;
        techTokens[2] = TSLA;
        techTokens[3] = AMD;
        uint16[] memory techWeights = new uint16[](4);
        techWeights[0] = 3500;
        techWeights[1] = 2500;
        techWeights[2] = 2500;
        techWeights[3] = 1500;
        vaultTech = factory.createBasket("Mega-Cap Growth", "H-TECH", techTokens, techWeights, 20, 20, 15, 150);

        // 3. H-CORE: US Equity Core (SPY 55%, AMZN 20%, TSLA 15%, PLTR 10%)
        address[] memory coreTokens = new address[](4);
        coreTokens[0] = SPY;
        coreTokens[1] = AMZN;
        coreTokens[2] = TSLA;
        coreTokens[3] = PLTR;
        uint16[] memory coreWeights = new uint16[](4);
        coreWeights[0] = 5500;
        coreWeights[1] = 2000;
        coreWeights[2] = 1500;
        coreWeights[3] = 1000;
        vaultCore = factory.createBasket("US Equity Core", "H-CORE", coreTokens, coreWeights, 15, 15, 10, 100);
    }
}
