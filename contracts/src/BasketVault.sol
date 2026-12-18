// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "./interfaces/IERC20.sol";
import {IPriceOracle} from "./interfaces/IPriceOracle.sol";

/// @title BasketVault
/// @notice ERC-20 index share vault backed by weighted Robinhood Chain Stock Tokens
///         and buffered settlement stablecoin (USDC / USDG).
contract BasketVault is IERC20 {
    uint256 public constant TOTAL_BPS = 10_000;
    uint256 public constant MAX_FEE_BPS = 200;
    uint256 public constant INITIAL_NAV_E18 = 100e18;
    uint256 public constant MAX_REBALANCE_COOLDOWN = 7 days;

    string public override name;
    string public override symbol;
    uint8 public constant override decimals = 18;

    uint256 public override totalSupply;
    mapping(address => uint256) public override balanceOf;
    mapping(address => mapping(address => uint256)) public override allowance;

    address public immutable factory;
    address public owner;
    address public feeRecipient;
    IPriceOracle public oracle;
    IERC20 public settlementToken;

    uint16 public mintFeeBps;
    uint16 public redeemFeeBps;
    uint16 public rebalanceFeeBps;
    uint16 public thresholdBps;
    uint256 public rebalanceCooldown = 5 minutes;
    uint256 public lastRebalanceAt;
    bool public paused;

    address[] public constituents;
    uint16[] public targetWeightsBps;

    uint256 private _lock = 1;

    event Minted(address indexed account, uint256 settlementIn, uint256 sharesOut, uint256 feeAmount);
    event Redeemed(address indexed account, uint256 sharesIn, uint256 usdOut, uint256 feeAmount);
    event Rebalanced(address indexed caller, uint256 maxDriftBeforeBps, uint256 feeAmount);
    event FeesUpdated(uint16 mintFeeBps, uint16 redeemFeeBps, uint16 rebalanceFeeBps, uint16 thresholdBps);
    event PausedSet(bool paused);
    event OracleUpdated(address indexed previousOracle, address indexed newOracle);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event FeeRecipientUpdated(address indexed previousRecipient, address indexed newRecipient);
    event RebalanceCooldownUpdated(uint256 previousCooldown, uint256 newCooldown);

    error Unauthorized();
    error Paused();
    error Reentrant();
    error ZeroAddress();
    error InvalidWeights();
    error InvalidThreshold();
    error InvalidDecimals();
    error FeeTooHigh();
    error ZeroAmount();
    error InsufficientBalance();
    error InsufficientAllowance();
    error TransferFailed();
    error SlippageExceeded(uint256 actual, uint256 minimum);
    error DriftBelowThreshold(uint256 maxDriftBps, uint256 thresholdBps);
    error RebalanceCooldownActive(uint256 nextAllowedAt);
    error CooldownTooLong();

    modifier nonReentrant() {
        if (_lock != 1) revert Reentrant();
        _lock = 2;
        _;
        _lock = 1;
    }

    modifier onlyOwner() {
        if (msg.sender != owner && msg.sender != factory) revert Unauthorized();
        _;
    }

    modifier whenNotPaused() {
        if (paused) revert Paused();
        _;
    }

    constructor(
        string memory _name,
        string memory _symbol,
        address _owner,
        address _feeRecipient,
        address _oracle,
        address _settlementToken,
        address[] memory _constituents,
        uint16[] memory _targetWeightsBps,
        uint16 _mintFeeBps,
        uint16 _redeemFeeBps,
        uint16 _rebalanceFeeBps,
        uint16 _thresholdBps
    ) {
        if (_owner == address(0) || _oracle == address(0) || _settlementToken == address(0)) {
            revert ZeroAddress();
        }
        if (_mintFeeBps > MAX_FEE_BPS || _redeemFeeBps > MAX_FEE_BPS || _rebalanceFeeBps > MAX_FEE_BPS) {
            revert FeeTooHigh();
        }
        if (_thresholdBps == 0 || _thresholdBps > TOTAL_BPS) {
            revert InvalidThreshold();
        }

        _initConstituents(_constituents, _targetWeightsBps);

        name = _name;
        symbol = _symbol;
        factory = msg.sender;
        owner = _owner;
        feeRecipient = _feeRecipient;
        oracle = IPriceOracle(_oracle);
        settlementToken = IERC20(_settlementToken);
        mintFeeBps = _mintFeeBps;
        redeemFeeBps = _redeemFeeBps;
        rebalanceFeeBps = _rebalanceFeeBps;
        thresholdBps = _thresholdBps;

        emit OwnershipTransferred(address(0), _owner);
    }

    function constituentCount() external view returns (uint256) {
        return constituents.length;
    }

    /// @notice Total 18-decimal USD value of constituent Stock Tokens held by the vault.
    function constituentNavE18() public view returns (uint256 nav) {
        for (uint256 i = 0; i < constituents.length; i++) {
            uint256 bal = IERC20(constituents[i]).balanceOf(address(this));
            if (bal > 0) {
                uint256 scaledBal = _scaleToE18(bal, IERC20(constituents[i]).decimals());
                uint256 price = oracle.getPriceE18(constituents[i]);
                nav += (scaledBal * price) / 1e18;
            }
        }
    }

    /// @notice Total 18-decimal USD value of settlement stablecoin held by the vault.
    function settlementNavE18() public view returns (uint256) {
        uint256 bal = settlementToken.balanceOf(address(this));
        if (bal == 0) return 0;
        return _scaleToE18(bal, settlementToken.decimals());
    }

    /// @notice Total 18-decimal USD NAV of the vault (constituents + buffered settlement stablecoin).
    function totalNavE18() public view returns (uint256) {
        return constituentNavE18() + settlementNavE18();
    }

    /// @notice Current 18-decimal USD NAV per basket share.
    function navPerShareE18() public view returns (uint256) {
        if (totalSupply == 0) return INITIAL_NAV_E18;
        return (totalNavE18() * 1e18) / totalSupply;
    }

    /// @notice Current constituent weights in bps and maximum absolute drift from targets.
    function currentWeightsBps() public view returns (uint16[] memory weights, uint256 maxDrift) {
        uint256 len = constituents.length;
        weights = new uint16[](len);
        uint256 nav = constituentNavE18();
        if (nav == 0) {
            for (uint256 i = 0; i < len; i++) {
                weights[i] = targetWeightsBps[i];
            }
            return (weights, 0);
        }
        for (uint256 i = 0; i < len; i++) {
            uint256 bal = IERC20(constituents[i]).balanceOf(address(this));
            uint256 val = 0;
            if (bal > 0) {
                uint256 scaledBal = _scaleToE18(bal, IERC20(constituents[i]).decimals());
                val = (scaledBal * oracle.getPriceE18(constituents[i])) / 1e18;
            }
            uint256 w = (val * TOTAL_BPS) / nav;
            weights[i] = uint16(w);
            uint256 target = targetWeightsBps[i];
            uint256 drift = w > target ? w - target : target - w;
            if (drift > maxDrift) maxDrift = drift;
        }
    }

    /// @notice Mint basket shares by depositing underlying Stock Tokens.
    /// @param amountsIn Token amounts in each constituent's native decimals.
    /// @param receiver Recipient of the newly minted 18-decimal basket shares.
    /// @param minSharesOut Minimum acceptable shares out (slippage protection).
    function mintWithUnderlying(uint256[] calldata amountsIn, address receiver, uint256 minSharesOut)
        external
        nonReentrant
        whenNotPaused
        returns (uint256 sharesOut)
    {
        if (receiver == address(0)) revert ZeroAddress();
        if (amountsIn.length != constituents.length) revert InvalidWeights();

        uint256 sharePrice = navPerShareE18();
        if (sharePrice == 0) revert ZeroAmount();

        uint256 depositUsdE18;
        for (uint256 i = 0; i < constituents.length; i++) {
            if (amountsIn[i] == 0) revert ZeroAmount();
            _safeTransferFrom(constituents[i], msg.sender, address(this), amountsIn[i]);
            uint256 scaledAmt = _scaleToE18(amountsIn[i], IERC20(constituents[i]).decimals());
            depositUsdE18 += (scaledAmt * oracle.getPriceE18(constituents[i])) / 1e18;
        }

        uint256 feeUsd = feeRecipient == address(0) ? 0 : (depositUsdE18 * mintFeeBps) / TOTAL_BPS;
        uint256 netUsd = depositUsdE18 - feeUsd;
        sharesOut = (netUsd * 1e18) / sharePrice;
        if (sharesOut == 0) revert ZeroAmount();
        if (sharesOut < minSharesOut) revert SlippageExceeded(sharesOut, minSharesOut);

        if (feeUsd > 0) {
            uint256 feeShares = (feeUsd * 1e18) / sharePrice;
            if (feeShares > 0) _mint(feeRecipient, feeShares);
        }
        _mint(receiver, sharesOut);
        emit Minted(receiver, depositUsdE18, sharesOut, feeUsd);
    }

    /// @notice Mint basket shares with settlement stablecoin (e.g. 6-decimal USDC or 6/18-decimal USDG).
    /// @param settlementIn Stablecoin amount in `settlementToken.decimals()` units.
    /// @param receiver Recipient of the newly minted 18-decimal basket shares.
    /// @param minSharesOut Minimum acceptable 18-decimal shares out (slippage protection).
    function mintWithSettlement(uint256 settlementIn, address receiver, uint256 minSharesOut)
        external
        nonReentrant
        whenNotPaused
        returns (uint256 sharesOut)
    {
        if (settlementIn == 0) revert ZeroAmount();
        if (receiver == address(0)) revert ZeroAddress();

        uint256 sharePrice = navPerShareE18();
        if (sharePrice == 0) revert ZeroAmount();

        _safeTransferFrom(address(settlementToken), msg.sender, address(this), settlementIn);

        uint256 feeAmount = feeRecipient == address(0) ? 0 : (settlementIn * mintFeeBps) / TOTAL_BPS;
        if (feeAmount > 0) {
            _safeTransfer(address(settlementToken), feeRecipient, feeAmount);
        }

        uint256 netAmount = settlementIn - feeAmount;
        uint256 netUsdE18 = _scaleToE18(netAmount, settlementToken.decimals());
        sharesOut = (netUsdE18 * 1e18) / sharePrice;
        if (sharesOut == 0) revert ZeroAmount();
        if (sharesOut < minSharesOut) revert SlippageExceeded(sharesOut, minSharesOut);

        _mint(receiver, sharesOut);
        emit Minted(receiver, settlementIn, sharesOut, feeAmount);
    }

    /// @notice Redeem basket shares for pro-rata underlying Stock Tokens and any buffered settlement stablecoin.
    /// @param sharesIn Amount of 18-decimal basket shares to redeem.
    /// @param receiver Recipient of the redeemed underlying tokens and settlement balance.
    /// @param minUsdOut Minimum total redeemed value in 18-decimal USD (1e18 = $1.00) or revert.
    function redeem(uint256 sharesIn, address receiver, uint256 minUsdOut)
        external
        nonReentrant
        whenNotPaused
        returns (uint256[] memory amountsOut)
    {
        if (sharesIn == 0) revert ZeroAmount();
        if (receiver == address(0)) revert ZeroAddress();
        if (balanceOf[msg.sender] < sharesIn) revert InsufficientBalance();

        uint256 supply = totalSupply;
        uint256 feeShares = feeRecipient == address(0) ? 0 : (sharesIn * redeemFeeBps) / TOTAL_BPS;
        uint256 netShares = sharesIn - feeShares;

        _burn(msg.sender, sharesIn);
        if (feeShares > 0) {
            _mint(feeRecipient, feeShares);
        }

        amountsOut = new uint256[](constituents.length);
        uint256 usdOut = _distributeConstituents(receiver, netShares, supply, amountsOut);
        usdOut += _distributeSettlement(receiver, netShares, supply);

        if (usdOut < minUsdOut) revert SlippageExceeded(usdOut, minUsdOut);

        uint256 feeUsd = (netShares > 0 && feeShares > 0) ? (usdOut * feeShares) / netShares : 0;
        emit Redeemed(receiver, sharesIn, usdOut, feeUsd);
    }

    /// @notice Rebalance permissionlessly or via keeper/agent when drift meets or exceeds thresholdBps.
    function triggerRebalance() external nonReentrant whenNotPaused {
        if (lastRebalanceAt != 0 && block.timestamp < lastRebalanceAt + rebalanceCooldown) {
            revert RebalanceCooldownActive(lastRebalanceAt + rebalanceCooldown);
        }
        (, uint256 maxDrift) = currentWeightsBps();
        if (maxDrift < thresholdBps) revert DriftBelowThreshold(maxDrift, thresholdBps);

        lastRebalanceAt = block.timestamp;

        uint256 nav = totalNavE18();
        uint256 feeUsd = feeRecipient == address(0) ? 0 : (nav * rebalanceFeeBps) / TOTAL_BPS;
        if (feeUsd > 0 && totalSupply > 0 && nav > 0) {
            uint256 feeShares = (feeUsd * totalSupply) / nav;
            if (feeShares > 0) _mint(feeRecipient, feeShares);
        }
        emit Rebalanced(msg.sender, maxDrift, feeUsd);
    }

    /// @notice Update vault fee parameters and rebalance drift threshold.
    function setFees(
        uint16 _mintFeeBps,
        uint16 _redeemFeeBps,
        uint16 _rebalanceFeeBps,
        uint16 _thresholdBps
    ) external onlyOwner {
        if (_mintFeeBps > MAX_FEE_BPS || _redeemFeeBps > MAX_FEE_BPS || _rebalanceFeeBps > MAX_FEE_BPS) {
            revert FeeTooHigh();
        }
        if (_thresholdBps == 0 || _thresholdBps > TOTAL_BPS) {
            revert InvalidThreshold();
        }
        mintFeeBps = _mintFeeBps;
        redeemFeeBps = _redeemFeeBps;
        rebalanceFeeBps = _rebalanceFeeBps;
        thresholdBps = _thresholdBps;
        emit FeesUpdated(_mintFeeBps, _redeemFeeBps, _rebalanceFeeBps, _thresholdBps);
    }

    /// @notice Pause or unpause minting, redeeming, and rebalancing on this vault.
    function setPaused(bool _paused) external onlyOwner {
        paused = _paused;
        emit PausedSet(_paused);
    }

    /// @notice Update the price oracle address used for NAV and drift valuation.
    function updateOracle(address newOracle) external onlyOwner {
        if (newOracle == address(0)) revert ZeroAddress();
        address previous = address(oracle);
        oracle = IPriceOracle(newOracle);
        emit OracleUpdated(previous, newOracle);
    }

    /// @notice Update the protocol fee recipient address (address(0) disables fee accrual).
    function setFeeRecipient(address newFeeRecipient) external onlyOwner {
        address previous = feeRecipient;
        feeRecipient = newFeeRecipient;
        emit FeeRecipientUpdated(previous, newFeeRecipient);
    }

    /// @notice Update minimum cooldown between rebalance triggers.
    function setRebalanceCooldown(uint256 newCooldown) external onlyOwner {
        if (newCooldown > MAX_REBALANCE_COOLDOWN) revert CooldownTooLong();
        uint256 previous = rebalanceCooldown;
        rebalanceCooldown = newCooldown;
        emit RebalanceCooldownUpdated(previous, newCooldown);
    }

    /// @notice Transfer vault ownership to a new owner address.
    function transferOwnership(address newOwner) external {
        if (msg.sender != owner) revert Unauthorized();
        if (newOwner == address(0)) revert ZeroAddress();
        address previous = owner;
        owner = newOwner;
        emit OwnershipTransferred(previous, newOwner);
    }

    function transfer(address to, uint256 value) external override returns (bool) {
        _transfer(msg.sender, to, value);
        return true;
    }

    function approve(address spender, uint256 value) external override returns (bool) {
        if (spender == address(0)) revert ZeroAddress();
        allowance[msg.sender][spender] = value;
        emit Approval(msg.sender, spender, value);
        return true;
    }

    function transferFrom(address from, address to, uint256 value) external override returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        if (allowed != type(uint256).max) {
            if (allowed < value) revert InsufficientAllowance();
            allowance[from][msg.sender] = allowed - value;
        }
        _transfer(from, to, value);
        return true;
    }

    function _initConstituents(address[] memory _constituents, uint16[] memory _targetWeightsBps) internal {
        uint256 len = _constituents.length;
        if (len < 2 || len != _targetWeightsBps.length) {
            revert InvalidWeights();
        }
        uint256 sum;
        for (uint256 i = 0; i < len; i++) {
            if (_constituents[i] == address(0) || _targetWeightsBps[i] == 0) revert InvalidWeights();
            for (uint256 j = i + 1; j < len; j++) {
                if (_constituents[i] == _constituents[j]) revert InvalidWeights();
            }
            sum += _targetWeightsBps[i];
            constituents.push(_constituents[i]);
            targetWeightsBps.push(_targetWeightsBps[i]);
        }
        if (sum != TOTAL_BPS) revert InvalidWeights();
    }

    function _distributeConstituents(
        address receiver,
        uint256 netShares,
        uint256 supply,
        uint256[] memory amountsOut
    ) internal returns (uint256 usdOut) {
        for (uint256 i = 0; i < constituents.length; i++) {
            uint256 vaultBal = IERC20(constituents[i]).balanceOf(address(this));
            uint256 outAmt = (vaultBal * netShares) / supply;
            amountsOut[i] = outAmt;
            if (outAmt > 0) {
                _safeTransfer(constituents[i], receiver, outAmt);
                uint256 scaledOut = _scaleToE18(outAmt, IERC20(constituents[i]).decimals());
                usdOut += (scaledOut * oracle.getPriceE18(constituents[i])) / 1e18;
            }
        }
    }

    function _distributeSettlement(address receiver, uint256 netShares, uint256 supply)
        internal
        returns (uint256 usdOut)
    {
        uint256 settlementBal = settlementToken.balanceOf(address(this));
        if (settlementBal > 0) {
            uint256 settlementOut = (settlementBal * netShares) / supply;
            if (settlementOut > 0) {
                _safeTransfer(address(settlementToken), receiver, settlementOut);
                usdOut = _scaleToE18(settlementOut, settlementToken.decimals());
            }
        }
    }

    function _scaleToE18(uint256 amount, uint8 tokenDecimals) internal pure returns (uint256) {
        if (tokenDecimals == 18) return amount;
        if (tokenDecimals < 18) {
            return amount * (uint256(10) ** uint256(18 - tokenDecimals));
        }
        if (tokenDecimals > 36) revert InvalidDecimals();
        return amount / (uint256(10) ** uint256(tokenDecimals - 18));
    }

    function _transfer(address from, address to, uint256 value) internal {
        if (to == address(0)) revert ZeroAddress();
        if (balanceOf[from] < value) revert InsufficientBalance();
        balanceOf[from] -= value;
        balanceOf[to] += value;
        emit Transfer(from, to, value);
    }

    function _mint(address to, uint256 value) internal {
        if (to == address(0)) revert ZeroAddress();
        totalSupply += value;
        balanceOf[to] += value;
        emit Transfer(address(0), to, value);
    }

    function _burn(address from, uint256 value) internal {
        if (balanceOf[from] < value) revert InsufficientBalance();
        balanceOf[from] -= value;
        totalSupply -= value;
        emit Transfer(from, address(0), value);
    }

    function _safeTransfer(address token, address to, uint256 value) internal {
        (bool ok, bytes memory data) = token.call(abi.encodeWithSelector(IERC20.transfer.selector, to, value));
        if (!ok || (data.length > 0 && !abi.decode(data, (bool)))) revert TransferFailed();
    }

    function _safeTransferFrom(address token, address from, address to, uint256 value) internal {
        (bool ok, bytes memory data) =
            token.call(abi.encodeWithSelector(IERC20.transferFrom.selector, from, to, value));
        if (!ok || (data.length > 0 && !abi.decode(data, (bool)))) revert TransferFailed();
    }
}
