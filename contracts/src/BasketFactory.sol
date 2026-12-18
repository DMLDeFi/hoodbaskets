// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {BasketVault} from "./BasketVault.sol";

/// @title BasketFactory
/// @notice Factory and owner governance registry for HoodBaskets Stock Token index vaults.
contract BasketFactory {
    uint16 public constant MAX_FEE_BPS = 200;

    address public owner;
    address public feeRecipient;
    address public oracle;
    address public settlementToken;

    uint16 public defaultMintFeeBps = 20;
    uint16 public defaultRedeemFeeBps = 20;
    uint16 public defaultRebalanceFeeBps = 15;
    uint16 public defaultThresholdBps = 150;
    bool public paused;

    mapping(address => bool) public approvedTokens;
    address[] public baskets;

    struct VaultInit {
        string name;
        string symbol;
        address[] constituents;
        uint16[] targetWeightsBps;
        uint16 mintFeeBps;
        uint16 redeemFeeBps;
        uint16 rebalanceFeeBps;
        uint16 thresholdBps;
    }

    event BasketCreated(address indexed vault, string name, string symbol, address indexed creator);
    event TokenAllowlistUpdated(address indexed token, bool approved);
    event DefaultFeesUpdated(uint16 mintFeeBps, uint16 redeemFeeBps, uint16 rebalanceFeeBps);
    event FactoryPaused(bool paused);
    event OracleUpdated(address indexed previousOracle, address indexed newOracle);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event FeeRecipientUpdated(address indexed previousRecipient, address indexed newRecipient);

    error Unauthorized();
    error ZeroAddress();
    error FeeTooHigh();
    error TokenNotApproved(address token);
    error FactoryIsPaused();

    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    constructor(address _owner, address _feeRecipient, address _oracle, address _settlementToken) {
        if (_owner == address(0) || _oracle == address(0) || _settlementToken == address(0)) {
            revert ZeroAddress();
        }
        owner = _owner;
        feeRecipient = _feeRecipient;
        oracle = _oracle;
        settlementToken = _settlementToken;
        emit OwnershipTransferred(address(0), _owner);
    }

    function basketCount() external view returns (uint256) {
        return baskets.length;
    }

    function getAllBaskets() external view returns (address[] memory) {
        return baskets;
    }

    function setApprovedToken(address token, bool approved) external onlyOwner {
        if (token == address(0)) revert ZeroAddress();
        approvedTokens[token] = approved;
        emit TokenAllowlistUpdated(token, approved);
    }

    function setApprovedTokensBatch(address[] calldata tokens, bool approved) external onlyOwner {
        for (uint256 i = 0; i < tokens.length; i++) {
            if (tokens[i] == address(0)) revert ZeroAddress();
            approvedTokens[tokens[i]] = approved;
            emit TokenAllowlistUpdated(tokens[i], approved);
        }
    }

    function createBasket(
        string memory name,
        string memory symbol,
        address[] memory constituents,
        uint16[] memory targetWeightsBps,
        uint16 mintFeeBps,
        uint16 redeemFeeBps,
        uint16 rebalanceFeeBps,
        uint16 thresholdBps
    ) external returns (address vault) {
        if (paused) revert FactoryIsPaused();
        _validateApproved(constituents);

        VaultInit memory params;
        params.name = name;
        params.symbol = symbol;
        params.constituents = constituents;
        params.targetWeightsBps = targetWeightsBps;
        params.mintFeeBps = mintFeeBps == 0 ? defaultMintFeeBps : mintFeeBps;
        params.redeemFeeBps = redeemFeeBps == 0 ? defaultRedeemFeeBps : redeemFeeBps;
        params.rebalanceFeeBps = rebalanceFeeBps == 0 ? defaultRebalanceFeeBps : rebalanceFeeBps;
        params.thresholdBps = thresholdBps == 0 ? defaultThresholdBps : thresholdBps;

        vault = _deployVault(params);
        baskets.push(vault);
        emit BasketCreated(vault, name, symbol, msg.sender);
    }

    function setDefaultFees(uint16 _mint, uint16 _redeem, uint16 _rebalance) external onlyOwner {
        if (_mint > MAX_FEE_BPS || _redeem > MAX_FEE_BPS || _rebalance > MAX_FEE_BPS) {
            revert FeeTooHigh();
        }
        defaultMintFeeBps = _mint;
        defaultRedeemFeeBps = _redeem;
        defaultRebalanceFeeBps = _rebalance;
        emit DefaultFeesUpdated(_mint, _redeem, _rebalance);
    }

    function setPaused(bool _paused) external onlyOwner {
        paused = _paused;
        emit FactoryPaused(_paused);
    }

    /// @notice Update the oracle used for newly created baskets.
    function updateOracle(address newOracle) external onlyOwner {
        if (newOracle == address(0)) revert ZeroAddress();
        address previous = oracle;
        oracle = newOracle;
        emit OracleUpdated(previous, newOracle);
    }

    /// @notice Update the oracle on the factory and propagate it to every deployed basket vault.
    function updateOracleForAllBaskets(address newOracle) external onlyOwner {
        if (newOracle == address(0)) revert ZeroAddress();
        address previous = oracle;
        oracle = newOracle;
        emit OracleUpdated(previous, newOracle);

        for (uint256 i = 0; i < baskets.length; i++) {
            BasketVault(baskets[i]).updateOracle(newOracle);
        }
    }

    /// @notice Update the default protocol fee recipient for newly created baskets.
    function setFeeRecipient(address newFeeRecipient) external onlyOwner {
        address previous = feeRecipient;
        feeRecipient = newFeeRecipient;
        emit FeeRecipientUpdated(previous, newFeeRecipient);
    }

    /// @notice Transfer factory ownership to a new owner address.
    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        address previous = owner;
        owner = newOwner;
        emit OwnershipTransferred(previous, newOwner);
    }

    function _validateApproved(address[] memory constituents) internal view {
        for (uint256 i = 0; i < constituents.length; i++) {
            if (!approvedTokens[constituents[i]]) revert TokenNotApproved(constituents[i]);
        }
    }

    function _deployVault(VaultInit memory p) internal returns (address) {
        BasketVault created = new BasketVault(
            p.name,
            p.symbol,
            owner,
            feeRecipient,
            oracle,
            settlementToken,
            p.constituents,
            p.targetWeightsBps,
            p.mintFeeBps,
            p.redeemFeeBps,
            p.rebalanceFeeBps,
            p.thresholdBps
        );
        return address(created);
    }
}
