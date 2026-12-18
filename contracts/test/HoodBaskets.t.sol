// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "../src/interfaces/IERC20.sol";
import {AggregatorV3Interface} from "../src/interfaces/AggregatorV3Interface.sol";
import {MockPriceOracle} from "../src/MockPriceOracle.sol";
import {ChainlinkPriceOracle} from "../src/ChainlinkPriceOracle.sol";
import {BasketFactory} from "../src/BasketFactory.sol";
import {BasketVault} from "../src/BasketVault.sol";

interface IVmTest {
    function warp(uint256 newTimestamp) external;
    function prank(address msgSender) external;
    function startPrank(address msgSender) external;
    function stopPrank() external;
    function expectRevert() external;
    function expectRevert(bytes4 revertData) external;
    function expectRevert(bytes calldata revertData) external;
}

/// @notice Minimal pure-Solidity assertion base (zero forge-std dependency).
abstract contract AssertBase {
    address internal constant VM_ADDRESS = address(uint160(uint256(keccak256("hevm cheat code"))));
    IVmTest internal constant vm = IVmTest(VM_ADDRESS);

    function assertEq(uint256 a, uint256 b, string memory message) internal pure {
        require(a == b, message);
    }

    function assertEq(int256 a, int256 b, string memory message) internal pure {
        require(a == b, message);
    }

    function assertEq(address a, address b, string memory message) internal pure {
        require(a == b, message);
    }

    function assertEq(bool a, bool b, string memory message) internal pure {
        require(a == b, message);
    }

    function assertGt(uint256 a, uint256 b, string memory message) internal pure {
        require(a > b, message);
    }

    function assertTrue(bool condition, string memory message) internal pure {
        require(condition, message);
    }
}

/// @notice Minimal ERC-20 mock supporting arbitrary decimals (6 for USDC, 18 for Stock Tokens / USDG).
contract TestERC20 is IERC20 {
    string public override name;
    string public override symbol;
    uint8 public override decimals;
    uint256 public override totalSupply;

    mapping(address => uint256) public override balanceOf;
    mapping(address => mapping(address => uint256)) public override allowance;

    constructor(string memory _name, string memory _symbol, uint8 _decimals) {
        name = _name;
        symbol = _symbol;
        decimals = _decimals;
    }

    function mint(address to, uint256 value) external {
        totalSupply += value;
        balanceOf[to] += value;
        emit Transfer(address(0), to, value);
    }

    function approve(address spender, uint256 value) external override returns (bool) {
        allowance[msg.sender][spender] = value;
        emit Approval(msg.sender, spender, value);
        return true;
    }

    function transfer(address to, uint256 value) external override returns (bool) {
        require(balanceOf[msg.sender] >= value, "insufficient");
        balanceOf[msg.sender] -= value;
        balanceOf[to] += value;
        emit Transfer(msg.sender, to, value);
        return true;
    }

    function transferFrom(address from, address to, uint256 value) external override returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        if (allowed != type(uint256).max) {
            require(allowed >= value, "allowance");
            allowance[from][msg.sender] = allowed - value;
        }
        require(balanceOf[from] >= value, "insufficient");
        balanceOf[from] -= value;
        balanceOf[to] += value;
        emit Transfer(from, to, value);
        return true;
    }
}

/// @notice Minimal Chainlink AggregatorV3Interface mock for testing decimal scaling and staleness checks.
contract MockAggregatorV3 is AggregatorV3Interface {
    uint8 public override decimals;
    string public override description;
    uint256 public constant override version = 4;

    uint80 internal _roundId;
    int256 internal _answer;
    uint256 internal _startedAt;
    uint256 internal _updatedAt;
    uint80 internal _answeredInRound;

    constructor(uint8 _decimals, string memory _description, int256 initialAnswer) {
        decimals = _decimals;
        description = _description;
        _roundId = 1;
        _answer = initialAnswer;
        _startedAt = block.timestamp;
        _updatedAt = block.timestamp;
        _answeredInRound = 1;
    }

    function setRoundData(uint80 roundId_, int256 answer_, uint256 updatedAt_, uint80 answeredInRound_) external {
        _roundId = roundId_;
        _answer = answer_;
        _startedAt = updatedAt_;
        _updatedAt = updatedAt_;
        _answeredInRound = answeredInRound_;
    }

    function getRoundData(uint80)
        external
        view
        override
        returns (
            uint80 roundId,
            int256 answer,
            uint256 startedAt,
            uint256 updatedAt,
            uint80 answeredInRound
        )
    {
        return (_roundId, _answer, _startedAt, _updatedAt, _answeredInRound);
    }

    function latestRoundData()
        external
        view
        override
        returns (
            uint80 roundId,
            int256 answer,
            uint256 startedAt,
            uint256 updatedAt,
            uint80 answeredInRound
        )
    {
        return (_roundId, _answer, _startedAt, _updatedAt, _answeredInRound);
    }
}

/// @title HoodBasketsTest
/// @notice End-to-end Foundry unit & integration test suite for HoodBaskets contracts.
contract HoodBasketsTest is AssertBase {
    address internal constant ALICE = address(0x1001);
    address internal constant BOB = address(0x1002);
    address internal constant TREASURY = address(0x1003);
    address internal constant NEW_OWNER = address(0x1004);

    uint256 internal constant START_TIME = 1_700_000_000;

    TestERC20 internal usdc;
    TestERC20 internal usdg;
    TestERC20 internal amd;
    TestERC20 internal pltr;
    TestERC20 internal tsla;
    TestERC20 internal unapprovedToken;

    MockPriceOracle internal mockOracle;
    ChainlinkPriceOracle internal chainlinkOracle;
    MockAggregatorV3 internal amdFeed8;
    MockAggregatorV3 internal pltrFeed6;
    MockAggregatorV3 internal tslaFeed18;

    BasketFactory internal factory;
    BasketVault internal vault;

    function setUp() public {
        vm.warp(START_TIME);

        usdc = new TestERC20("USD Coin", "USDC", 6);
        usdg = new TestERC20("Global Dollar", "USDG", 18);
        amd = new TestERC20("AMD Stock Token", "AMD", 18);
        pltr = new TestERC20("Palantir Stock Token", "PLTR", 18);
        tsla = new TestERC20("Tesla Stock Token", "TSLA", 18);
        unapprovedToken = new TestERC20("Unapproved", "BAD", 18);

        mockOracle = new MockPriceOracle(address(this));
        address[] memory assets = new address[](3);
        assets[0] = address(amd);
        assets[1] = address(pltr);
        assets[2] = address(tsla);

        uint256[] memory prices = new uint256[](3);
        prices[0] = 160e18;
        prices[1] = 80e18;
        prices[2] = 400e18;
        mockOracle.setPrices(assets, prices);

        chainlinkOracle = new ChainlinkPriceOracle(address(this), 1 hours);
        amdFeed8 = new MockAggregatorV3(8, "AMD / USD", 160_00000000);
        pltrFeed6 = new MockAggregatorV3(6, "PLTR / USD", 80_000000);
        tslaFeed18 = new MockAggregatorV3(18, "TSLA / USD", 400e18);

        address[] memory feedAddrs = new address[](3);
        feedAddrs[0] = address(amdFeed8);
        feedAddrs[1] = address(pltrFeed6);
        feedAddrs[2] = address(tslaFeed18);
        chainlinkOracle.setFeeds(assets, feedAddrs);

        factory = new BasketFactory(address(this), TREASURY, address(mockOracle), address(usdc));
        factory.setApprovedTokensBatch(assets, true);

        uint16[] memory weights = new uint16[](3);
        weights[0] = 3500;
        weights[1] = 3500;
        weights[2] = 3000;

        address vaultAddr = factory.createBasket("AI & Compute Leaders", "H-AI", assets, weights, 25, 25, 15, 150);
        vault = BasketVault(vaultAddr);

        usdc.mint(ALICE, 100_000e6);
        usdc.mint(BOB, 100_000e6);
        usdg.mint(ALICE, 100_000e18);

        amd.mint(ALICE, 1_000e18);
        pltr.mint(ALICE, 1_000e18);
        tsla.mint(ALICE, 1_000e18);
    }

    // -------------------------------------------------------------------------
    // MockPriceOracle Tests
    // -------------------------------------------------------------------------

    function test_MockPriceOracle_PricesRoundDataAndOwnership() public {
        assertEq(uint256(mockOracle.decimals()), 18, "oracle decimals");
        assertEq(mockOracle.getPriceE18(address(amd)), 160e18, "amd price");

        (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound) =
            mockOracle.latestRoundData(address(tsla));
        assertGt(uint256(roundId), 0, "roundId");
        assertEq(answer, int256(400e18), "tsla answer");
        assertEq(startedAt, START_TIME, "startedAt");
        assertEq(updatedAt, START_TIME, "updatedAt");
        assertEq(uint256(answeredInRound), uint256(roundId), "answeredInRound");

        vm.prank(ALICE);
        vm.expectRevert(MockPriceOracle.Unauthorized.selector);
        mockOracle.setPrice(address(amd), 200e18);

        vm.expectRevert(MockPriceOracle.InvalidPrice.selector);
        mockOracle.setPrice(address(amd), 0);

        mockOracle.transferOwnership(NEW_OWNER);
        assertEq(mockOracle.owner(), NEW_OWNER, "new oracle owner");
    }

    // -------------------------------------------------------------------------
    // ChainlinkPriceOracle Tests
    // -------------------------------------------------------------------------

    function test_ChainlinkOracle_DecimalNormalization() public {
        assertEq(uint256(chainlinkOracle.decimals()), 18, "normalized decimals");

        // 8-decimal feed ($228.40 -> 228.40e18)
        amdFeed8.setRoundData(2, 228_40000000, block.timestamp, 2);
        assertEq(chainlinkOracle.getPriceE18(address(amd)), 228.40e18, "8-dec normalization");

        // 6-decimal feed ($80.25 -> 80.25e18)
        pltrFeed6.setRoundData(2, 80_250000, block.timestamp, 2);
        assertEq(chainlinkOracle.getPriceE18(address(pltr)), 80.25e18, "6-dec normalization");

        // 18-decimal feed passthrough ($400.00 -> 400e18)
        assertEq(chainlinkOracle.getPriceE18(address(tsla)), 400e18, "18-dec passthrough");

        (uint80 roundId, int256 answer, , uint256 updatedAt, uint80 answeredInRound) =
            chainlinkOracle.latestRoundData(address(amd));
        assertEq(uint256(roundId), 2, "roundId");
        assertEq(answer, int256(228.40e18), "normalized latestRoundData answer");
        assertEq(updatedAt, START_TIME, "updatedAt");
        assertEq(uint256(answeredInRound), 2, "answeredInRound");
    }

    function test_ChainlinkOracle_RevertsOnStaleInvalidAndUnsetFeeds() public {
        // Still fresh at exact boundary (START_TIME + 3600)
        vm.warp(START_TIME + 1 hours);
        assertEq(chainlinkOracle.getPriceE18(address(amd)), 160e18, "exact staleness boundary");

        // 1 second past maxStaleness must revert with StalePrice
        vm.warp(START_TIME + 1 hours + 1);
        vm.expectRevert(
            abi.encodeWithSelector(
                ChainlinkPriceOracle.StalePrice.selector, address(amd), START_TIME, uint256(1 hours)
            )
        );
        chainlinkOracle.getPriceE18(address(amd));

        // Custom per-asset staleness override (2 hours) allows reading
        chainlinkOracle.setFeedWithStaleness(address(amd), address(amdFeed8), 2 hours);
        assertEq(chainlinkOracle.getPriceE18(address(amd)), 160e18, "custom staleness override");

        // Non-positive answer reverts
        amdFeed8.setRoundData(3, 0, block.timestamp, 3);
        vm.expectRevert(abi.encodeWithSelector(ChainlinkPriceOracle.InvalidPrice.selector, address(amd), int256(0)));
        chainlinkOracle.getPriceE18(address(amd));

        amdFeed8.setRoundData(4, -50, block.timestamp, 4);
        vm.expectRevert(abi.encodeWithSelector(ChainlinkPriceOracle.InvalidPrice.selector, address(amd), int256(-50)));
        chainlinkOracle.getPriceE18(address(amd));

        // Incomplete round reverts
        amdFeed8.setRoundData(5, 160_00000000, block.timestamp, 4);
        vm.expectRevert(
            abi.encodeWithSelector(ChainlinkPriceOracle.IncompleteRound.selector, address(amd), uint80(5), uint80(4))
        );
        chainlinkOracle.getPriceE18(address(amd));

        // Unregistered asset reverts
        vm.expectRevert(abi.encodeWithSelector(ChainlinkPriceOracle.FeedNotSet.selector, address(unapprovedToken)));
        chainlinkOracle.getPriceE18(address(unapprovedToken));
    }

    // -------------------------------------------------------------------------
    // BasketFactory Tests
    // -------------------------------------------------------------------------

    function test_Factory_AllowlistPauseAndGovernance() public {
        assertEq(factory.basketCount(), 1, "initial basket count");
        assertEq(factory.getAllBaskets()[0], address(vault), "basket registry");

        // Unapproved token reverts
        address[] memory badAssets = new address[](2);
        badAssets[0] = address(amd);
        badAssets[1] = address(unapprovedToken);
        uint16[] memory w = new uint16[](2);
        w[0] = 5000;
        w[1] = 5000;

        vm.expectRevert(abi.encodeWithSelector(BasketFactory.TokenNotApproved.selector, address(unapprovedToken)));
        factory.createBasket("Bad Basket", "H-BAD", badAssets, w, 20, 20, 15, 150);

        // Paused factory reverts
        factory.setPaused(true);
        address[] memory goodAssets = new address[](2);
        goodAssets[0] = address(amd);
        goodAssets[1] = address(tsla);
        vm.expectRevert(BasketFactory.FactoryIsPaused.selector);
        factory.createBasket("Paused Basket", "H-PAUSED", goodAssets, w, 20, 20, 15, 150);
        factory.setPaused(false);

        // Update oracle across factory and all deployed vaults
        factory.updateOracleForAllBaskets(address(chainlinkOracle));
        assertEq(factory.oracle(), address(chainlinkOracle), "factory oracle updated");
        assertEq(address(vault.oracle()), address(chainlinkOracle), "vault oracle propagated");

        // Ownership transfer & unauthorized guard
        vm.prank(ALICE);
        vm.expectRevert(BasketFactory.Unauthorized.selector);
        factory.transferOwnership(ALICE);

        factory.transferOwnership(NEW_OWNER);
        assertEq(factory.owner(), NEW_OWNER, "factory ownership transferred");

        vm.expectRevert(BasketFactory.Unauthorized.selector);
        factory.updateOracle(address(mockOracle));
    }

    // -------------------------------------------------------------------------
    // BasketVault Mint, Redeem, Slippage, Rebalance & Pause Tests
    // -------------------------------------------------------------------------

    function test_Vault_MintWithSettlement_6DecUsdc() public {
        // Alice deposits $1,000 USDC (6 decimals); 25 bps mint fee = $2.50 -> $997.50 net -> 9.975 shares at $100 NAV
        vm.startPrank(ALICE);
        usdc.approve(address(vault), 1_000e6);
        uint256 aliceShares = vault.mintWithSettlement(1_000e6, ALICE, 9.97e18);
        vm.stopPrank();

        assertEq(aliceShares, 9.975e18, "alice shares from 6-dec USDC");
        assertEq(vault.balanceOf(ALICE), 9.975e18, "alice vault balance");
        assertEq(usdc.balanceOf(TREASURY), 2_500_000, "treasury 25bps fee");
        assertEq(usdc.balanceOf(address(vault)), 997_500_000, "vault retained USDC");
        assertEq(vault.totalNavE18(), 997.5e18, "vault totalNavE18");
        assertEq(vault.navPerShareE18(), 100e18, "navPerShare unchanged after first mint");

        // Second depositor Bob deposits $500 USDC -> must mint at exact $100/share with zero dilution
        vm.startPrank(BOB);
        usdc.approve(address(vault), 500e6);
        uint256 bobShares = vault.mintWithSettlement(500e6, BOB, 4.98e18);
        vm.stopPrank();

        assertEq(bobShares, 4.9875e18, "bob shares from 6-dec USDC");
        assertEq(vault.navPerShareE18(), 100e18, "navPerShare unchanged after second mint");
    }

    function test_Vault_MintWithSettlement_18DecUsdg() public {
        BasketFactory usdgFactory = new BasketFactory(address(this), TREASURY, address(chainlinkOracle), address(usdg));
        address[] memory assets = new address[](2);
        assets[0] = address(amd);
        assets[1] = address(tsla);
        usdgFactory.setApprovedTokensBatch(assets, true);

        uint16[] memory weights = new uint16[](2);
        weights[0] = 5000;
        weights[1] = 5000;

        BasketVault usdgVault = BasketVault(
            usdgFactory.createBasket("Mainnet USDG Basket", "H-USDG", assets, weights, 25, 25, 15, 150)
        );

        vm.startPrank(ALICE);
        usdg.approve(address(usdgVault), 1_000e18);
        uint256 sharesOut = usdgVault.mintWithSettlement(1_000e18, ALICE, 9.975e18);
        vm.stopPrank();

        assertEq(sharesOut, 9.975e18, "alice shares from 18-dec USDG");
        assertEq(usdg.balanceOf(TREASURY), 2.5e18, "treasury 18-dec fee");
        assertEq(usdgVault.navPerShareE18(), 100e18, "usdg vault navPerShare");
    }

    function test_Vault_RedeemSettlementAndSlippageRevert() public {
        vm.startPrank(ALICE);
        usdc.approve(address(vault), 1_000e6);

        // Slippage protection on mint: requesting 9.98 shares when only 9.975 will be minted must revert
        vm.expectRevert(
            abi.encodeWithSelector(BasketVault.SlippageExceeded.selector, uint256(9.975e18), uint256(9.98e18))
        );
        vault.mintWithSettlement(1_000e6, ALICE, 9.98e18);

        uint256 shares = vault.mintWithSettlement(1_000e6, ALICE, 9.975e18);

        // Slippage protection on redeem: net payout is 995.00625e18 USD; requiring 996e18 must revert
        vm.expectRevert(
            abi.encodeWithSelector(BasketVault.SlippageExceeded.selector, uint256(995.00625e18), uint256(996e18))
        );
        vault.redeem(shares, ALICE, 996e18);

        uint256 usdcBefore = usdc.balanceOf(ALICE);
        vault.redeem(shares, ALICE, 995e18);
        vm.stopPrank();

        assertEq(vault.balanceOf(ALICE), 0, "alice shares burned");
        assertEq(usdc.balanceOf(ALICE) - usdcBefore, 995_006_250, "alice pro-rata USDC redeemed");
        assertEq(vault.balanceOf(TREASURY), 0.0249375e18, "treasury redeem fee shares");
    }

    function test_Vault_UnderlyingMintRedeemRebalanceAndCooldown() public {
        // Deposit $10,000 exact target weights: $3,500 AMD (21.875), $3,500 PLTR (43.75), $3,000 TSLA (7.5)
        uint256[] memory amountsIn = new uint256[](3);
        amountsIn[0] = 21.875e18;
        amountsIn[1] = 43.75e18;
        amountsIn[2] = 7.5e18;

        vm.startPrank(ALICE);
        amd.approve(address(vault), amountsIn[0]);
        pltr.approve(address(vault), amountsIn[1]);
        tsla.approve(address(vault), amountsIn[2]);
        uint256 shares = vault.mintWithUnderlying(amountsIn, ALICE, 99.75e18);
        vm.stopPrank();

        assertEq(shares, 99.75e18, "alice underlying shares");
        assertEq(vault.balanceOf(TREASURY), 0.25e18, "treasury underlying mint fee shares");
        assertEq(vault.totalSupply(), 100e18, "total supply 100 shares");

        // Zero drift -> triggerRebalance must revert
        (, uint256 driftBefore) = vault.currentWeightsBps();
        assertEq(driftBefore, 0, "initial drift zero");
        vm.expectRevert(
            abi.encodeWithSelector(BasketVault.DriftBelowThreshold.selector, uint256(0), uint256(150))
        );
        vault.triggerRebalance();

        // Double AMD price ($160 -> $320): AMD weight jumps from 3500 to 5185 bps (drift 1685 >= 150)
        mockOracle.setPrice(address(amd), 320e18);
        (, uint256 driftAfter) = vault.currentWeightsBps();
        assertEq(driftAfter, 1685, "drift after AMD 2x");

        uint256 treasuryBefore = vault.balanceOf(TREASURY);
        vm.prank(BOB);
        vault.triggerRebalance();
        assertEq(vault.balanceOf(TREASURY) - treasuryBefore, 0.15e18, "rebalance 15bps fee shares");

        // Immediate second triggerRebalance hits cooldown
        uint256 nextAllowed = block.timestamp + vault.rebalanceCooldown();
        vm.expectRevert(abi.encodeWithSelector(BasketVault.RebalanceCooldownActive.selector, nextAllowed));
        vault.triggerRebalance();

        // After cooldown elapses, rebalance succeeds again
        vm.warp(nextAllowed);
        vault.triggerRebalance();

        // Redeem half of Alice's shares for pro-rata underlying stock tokens
        uint256 redeemShares = 50e18;
        vm.prank(ALICE);
        uint256[] memory out = vault.redeem(redeemShares, ALICE, 6_000e18);
        assertGt(out[0], 0, "redeemed AMD");
        assertGt(out[1], 0, "redeemed PLTR");
        assertGt(out[2], 0, "redeemed TSLA");
    }

    function test_Vault_PauseAndOwnershipGovernance() public {
        vault.setPaused(true);

        vm.startPrank(ALICE);
        usdc.approve(address(vault), 1_000e6);
        vm.expectRevert(BasketVault.Paused.selector);
        vault.mintWithSettlement(1_000e6, ALICE, 0);
        vm.stopPrank();

        vm.expectRevert(BasketVault.Paused.selector);
        vault.triggerRebalance();

        vault.setPaused(false);

        vm.startPrank(ALICE);
        uint256 shares = vault.mintWithSettlement(1_000e6, ALICE, 9.975e18);
        vm.stopPrank();
        assertEq(shares, 9.975e18, "mint resumed after unpause");

        // Pause blocks redeem as well
        vault.setPaused(true);
        vm.prank(ALICE);
        vm.expectRevert(BasketVault.Paused.selector);
        vault.redeem(shares, ALICE, 0);
        vault.setPaused(false);

        // Unauthorized cannot updateOracle or transferOwnership
        vm.prank(ALICE);
        vm.expectRevert(BasketVault.Unauthorized.selector);
        vault.updateOracle(address(chainlinkOracle));

        vm.prank(ALICE);
        vm.expectRevert(BasketVault.Unauthorized.selector);
        vault.transferOwnership(ALICE);

        // Owner updates oracle and transfers ownership
        vault.updateOracle(address(chainlinkOracle));
        assertEq(address(vault.oracle()), address(chainlinkOracle), "vault oracle updated");

        vault.transferOwnership(NEW_OWNER);
        assertEq(vault.owner(), NEW_OWNER, "vault ownership transferred");
    }
}
