// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ChainlinkPriceOracle} from "../src/ChainlinkPriceOracle.sol";
import {BasketFactory} from "../src/BasketFactory.sol";
import {BasketVault} from "../src/BasketVault.sol";

interface IVmMainnet {
    function addr(uint256 privateKey) external pure returns (address);
    function envAddress(string calldata name) external view returns (address);
    function envOr(string calldata name, uint256 defaultValue) external view returns (uint256);
    function envOr(string calldata name, address defaultValue) external view returns (address);
    function startBroadcast() external;
    function startBroadcast(uint256 privateKey) external;
    function stopBroadcast() external;
}

/// @title DeployMainnet
/// @notice Production Foundry deployment script for Robinhood Chain Mainnet (Chain ID 4663)
///         using ChainlinkPriceOracle and USDG settlement stablecoin.
/// @dev Zero external dependencies (no forge-std required).
/// Required environment variables:
///   USDG_ADDRESS
///   TOKEN_AMZN, TOKEN_TSLA, TOKEN_AMD, TOKEN_PLTR, TOKEN_NFLX, TOKEN_SPY
///   FEED_AMZN_USD, FEED_TSLA_USD, FEED_AMD_USD, FEED_PLTR_USD, FEED_NFLX_USD, FEED_SPY_USD
/// Optional environment variables:
///   PRIVATE_KEY (or pass --account / --ledger + --sender)
///   OWNER_ADDRESS (multisig / governance owner; defaults to deployer)
///   FEE_RECIPIENT (treasury address; defaults to OWNER_ADDRESS)
///   ORACLE_MAX_STALENESS (seconds; defaults to 3600)
contract DeployMainnet {
    address internal constant VM_ADDRESS = address(uint160(uint256(keccak256("hevm cheat code"))));
    IVmMainnet internal constant vm = IVmMainnet(VM_ADDRESS);

    uint256 public constant ROBINHOOD_MAINNET_CHAIN_ID = 4663;
    uint256 public constant DEFAULT_MAX_STALENESS = 1 hours;

    struct MainnetConfig {
        address usdg;
        address finalOwner;
        address feeRecipient;
        uint256 maxStaleness;
        address amzn;
        address tsla;
        address amd;
        address pltr;
        address nflx;
        address spy;
        address feedAmzn;
        address feedTsla;
        address feedAmd;
        address feedPltr;
        address feedNflx;
        address feedSpy;
    }

    struct MainnetDeployment {
        address oracle;
        address factory;
        address vaultAi;
        address vaultTech;
        address vaultCore;
    }

    function run() external returns (MainnetDeployment memory deployed) {
        require(
            block.chainid == ROBINHOOD_MAINNET_CHAIN_ID || block.chainid == 31337,
            "DeployMainnet: wrong chainId"
        );

        uint256 pk = vm.envOr("PRIVATE_KEY", uint256(0));
        address deployer = pk != 0 ? vm.addr(pk) : msg.sender;
        MainnetConfig memory cfg = _loadConfig(deployer);

        if (pk != 0) {
            vm.startBroadcast(pk);
        } else {
            vm.startBroadcast();
        }

        ChainlinkPriceOracle oracle = new ChainlinkPriceOracle(deployer, cfg.maxStaleness);
        address[] memory assets = _registerFeeds(oracle, cfg);

        BasketFactory factory = new BasketFactory(deployer, cfg.feeRecipient, address(oracle), cfg.usdg);
        factory.setApprovedTokensBatch(assets, true);

        (deployed.vaultAi, deployed.vaultTech, deployed.vaultCore) = _createDefaultBaskets(factory, cfg);
        deployed.oracle = address(oracle);
        deployed.factory = address(factory);

        if (cfg.finalOwner != deployer) {
            _transferAllOwnership(oracle, factory, deployed, cfg.finalOwner);
        }

        vm.stopBroadcast();
    }

    function _loadConfig(address deployer) internal view returns (MainnetConfig memory cfg) {
        cfg.usdg = vm.envAddress("USDG_ADDRESS");
        cfg.finalOwner = vm.envOr("OWNER_ADDRESS", deployer);
        cfg.feeRecipient = vm.envOr("FEE_RECIPIENT", cfg.finalOwner);
        cfg.maxStaleness = vm.envOr("ORACLE_MAX_STALENESS", DEFAULT_MAX_STALENESS);

        cfg.amzn = vm.envAddress("TOKEN_AMZN");
        cfg.tsla = vm.envAddress("TOKEN_TSLA");
        cfg.amd = vm.envAddress("TOKEN_AMD");
        cfg.pltr = vm.envAddress("TOKEN_PLTR");
        cfg.nflx = vm.envAddress("TOKEN_NFLX");
        cfg.spy = vm.envAddress("TOKEN_SPY");

        cfg.feedAmzn = vm.envAddress("FEED_AMZN_USD");
        cfg.feedTsla = vm.envAddress("FEED_TSLA_USD");
        cfg.feedAmd = vm.envAddress("FEED_AMD_USD");
        cfg.feedPltr = vm.envAddress("FEED_PLTR_USD");
        cfg.feedNflx = vm.envAddress("FEED_NFLX_USD");
        cfg.feedSpy = vm.envAddress("FEED_SPY_USD");

        require(cfg.usdg != address(0), "DeployMainnet: zero USDG");
        require(cfg.finalOwner != address(0), "DeployMainnet: zero owner");
        require(cfg.maxStaleness > 0, "DeployMainnet: zero staleness");
        require(
            cfg.amzn != address(0) && cfg.tsla != address(0) && cfg.amd != address(0) && cfg.pltr != address(0)
                && cfg.nflx != address(0) && cfg.spy != address(0),
            "DeployMainnet: zero token"
        );
        require(
            cfg.feedAmzn != address(0) && cfg.feedTsla != address(0) && cfg.feedAmd != address(0)
                && cfg.feedPltr != address(0) && cfg.feedNflx != address(0) && cfg.feedSpy != address(0),
            "DeployMainnet: zero feed"
        );
    }

    function _registerFeeds(ChainlinkPriceOracle oracle, MainnetConfig memory cfg)
        internal
        returns (address[] memory assets)
    {
        assets = new address[](6);
        assets[0] = cfg.amzn;
        assets[1] = cfg.tsla;
        assets[2] = cfg.amd;
        assets[3] = cfg.pltr;
        assets[4] = cfg.nflx;
        assets[5] = cfg.spy;

        address[] memory feeds = new address[](6);
        feeds[0] = cfg.feedAmzn;
        feeds[1] = cfg.feedTsla;
        feeds[2] = cfg.feedAmd;
        feeds[3] = cfg.feedPltr;
        feeds[4] = cfg.feedNflx;
        feeds[5] = cfg.feedSpy;

        oracle.setFeeds(assets, feeds);
    }

    function _createDefaultBaskets(BasketFactory factory, MainnetConfig memory cfg)
        internal
        returns (address vaultAi, address vaultTech, address vaultCore)
    {
        // 1. H-AI: AI & Compute Leaders (AMD 35%, PLTR 35%, TSLA 30%)
        address[] memory aiTokens = new address[](3);
        aiTokens[0] = cfg.amd;
        aiTokens[1] = cfg.pltr;
        aiTokens[2] = cfg.tsla;
        uint16[] memory aiWeights = new uint16[](3);
        aiWeights[0] = 3500;
        aiWeights[1] = 3500;
        aiWeights[2] = 3000;
        vaultAi = factory.createBasket("AI & Compute Leaders", "H-AI", aiTokens, aiWeights, 25, 25, 15, 150);

        // 2. H-TECH: Mega-Cap Growth (AMZN 35%, NFLX 25%, TSLA 25%, AMD 15%)
        address[] memory techTokens = new address[](4);
        techTokens[0] = cfg.amzn;
        techTokens[1] = cfg.nflx;
        techTokens[2] = cfg.tsla;
        techTokens[3] = cfg.amd;
        uint16[] memory techWeights = new uint16[](4);
        techWeights[0] = 3500;
        techWeights[1] = 2500;
        techWeights[2] = 2500;
        techWeights[3] = 1500;
        vaultTech = factory.createBasket("Mega-Cap Growth", "H-TECH", techTokens, techWeights, 20, 20, 15, 150);

        // 3. H-CORE: US Equity Core (SPY 55%, AMZN 20%, TSLA 15%, PLTR 10%)
        address[] memory coreTokens = new address[](4);
        coreTokens[0] = cfg.spy;
        coreTokens[1] = cfg.amzn;
        coreTokens[2] = cfg.tsla;
        coreTokens[3] = cfg.pltr;
        uint16[] memory coreWeights = new uint16[](4);
        coreWeights[0] = 5500;
        coreWeights[1] = 2000;
        coreWeights[2] = 1500;
        coreWeights[3] = 1000;
        vaultCore = factory.createBasket("US Equity Core", "H-CORE", coreTokens, coreWeights, 15, 15, 10, 100);
    }

    function _transferAllOwnership(
        ChainlinkPriceOracle oracle,
        BasketFactory factory,
        MainnetDeployment memory deployed,
        address newOwner
    ) internal {
        oracle.transferOwnership(newOwner);
        factory.transferOwnership(newOwner);
        BasketVault(deployed.vaultAi).transferOwnership(newOwner);
        BasketVault(deployed.vaultTech).transferOwnership(newOwner);
        BasketVault(deployed.vaultCore).transferOwnership(newOwner);
    }
}
