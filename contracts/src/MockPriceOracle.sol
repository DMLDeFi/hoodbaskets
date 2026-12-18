// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IPriceOracle} from "./interfaces/IPriceOracle.sol";

/// @title MockPriceOracle
/// @notice Chainlink-compatible 18-decimal price oracle for Robinhood Chain Testnet Stock Tokens.
contract MockPriceOracle is IPriceOracle {
    address public owner;
    uint80 public currentRoundId = 1;

    struct PriceEntry {
        uint256 priceE18;
        uint256 updatedAt;
    }

    mapping(address => PriceEntry) public prices;

    event PriceUpdated(address indexed asset, uint256 priceE18, uint256 updatedAt);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    error Unauthorized();
    error ZeroAddress();
    error InvalidPrice();
    error LengthMismatch();

    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    constructor(address initialOwner) {
        if (initialOwner == address(0)) revert ZeroAddress();
        owner = initialOwner;
        emit OwnershipTransferred(address(0), initialOwner);
    }

    function decimals() external pure override returns (uint8) {
        return 18;
    }

    function setPrice(address asset, uint256 priceE18) external onlyOwner {
        if (asset == address(0)) revert ZeroAddress();
        if (priceE18 == 0) revert InvalidPrice();
        currentRoundId += 1;
        prices[asset] = PriceEntry({priceE18: priceE18, updatedAt: block.timestamp});
        emit PriceUpdated(asset, priceE18, block.timestamp);
    }

    function setPrices(address[] calldata assets, uint256[] calldata pricesE18) external onlyOwner {
        if (assets.length != pricesE18.length) revert LengthMismatch();
        currentRoundId += 1;
        for (uint256 i = 0; i < assets.length; i++) {
            if (assets[i] == address(0)) revert ZeroAddress();
            if (pricesE18[i] == 0) revert InvalidPrice();
            prices[assets[i]] = PriceEntry({priceE18: pricesE18[i], updatedAt: block.timestamp});
            emit PriceUpdated(assets[i], pricesE18[i], block.timestamp);
        }
    }

    function getPriceE18(address asset) external view override returns (uint256) {
        uint256 p = prices[asset].priceE18;
        if (p == 0) revert InvalidPrice();
        return p;
    }

    function latestRoundData(address asset)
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
        PriceEntry memory entry = prices[asset];
        if (entry.priceE18 == 0 || entry.priceE18 > uint256(type(int256).max)) revert InvalidPrice();
        return (
            currentRoundId,
            int256(entry.priceE18),
            entry.updatedAt,
            entry.updatedAt,
            currentRoundId
        );
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }
}
