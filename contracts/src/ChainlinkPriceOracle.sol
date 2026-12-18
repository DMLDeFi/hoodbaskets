// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AggregatorV3Interface} from "./interfaces/AggregatorV3Interface.sol";
import {IPriceOracle} from "./interfaces/IPriceOracle.sol";

/// @title ChainlinkPriceOracle
/// @notice Production Chainlink AggregatorV3 adapter normalizing per-asset USD feeds to 18 decimals
///         with configurable staleness checks and positive-price validation.
contract ChainlinkPriceOracle is IPriceOracle {
    address public owner;
    uint256 public maxStaleness;

    mapping(address => AggregatorV3Interface) public feeds;
    mapping(address => uint256) public feedMaxStaleness;

    event FeedSet(address indexed asset, address indexed feed, uint8 feedDecimals, uint256 customMaxStaleness);
    event FeedRemoved(address indexed asset);
    event MaxStalenessUpdated(uint256 previousMaxStaleness, uint256 newMaxStaleness);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    error Unauthorized();
    error ZeroAddress();
    error InvalidStaleness();
    error LengthMismatch();
    error FeedNotSet(address asset);
    error InvalidDecimals(uint8 feedDecimals);
    error InvalidPrice(address asset, int256 answer);
    error StalePrice(address asset, uint256 updatedAt, uint256 maxAllowedAge);
    error IncompleteRound(address asset, uint80 roundId, uint80 answeredInRound);
    error PriceOverflow(address asset, uint256 priceE18);

    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    constructor(address initialOwner, uint256 _maxStaleness) {
        if (initialOwner == address(0)) revert ZeroAddress();
        if (_maxStaleness == 0) revert InvalidStaleness();

        owner = initialOwner;
        maxStaleness = _maxStaleness;

        emit OwnershipTransferred(address(0), initialOwner);
        emit MaxStalenessUpdated(0, _maxStaleness);
    }

    /// @notice Normalized oracle output precision (always 18 decimals, 1e18 = $1.00).
    function decimals() external pure override returns (uint8) {
        return 18;
    }

    /// @notice Register or update a Chainlink AggregatorV3 feed using the default maxStaleness.
    function setFeed(address asset, address feed) external onlyOwner {
        _setFeed(asset, feed, 0);
    }

    /// @notice Register or update a Chainlink feed with an optional per-asset maxStaleness override (0 = default).
    function setFeedWithStaleness(address asset, address feed, uint256 customMaxStaleness) external onlyOwner {
        _setFeed(asset, feed, customMaxStaleness);
    }

    /// @notice Batch-register Chainlink feeds using the default maxStaleness.
    function setFeeds(address[] calldata assets, address[] calldata feedAddresses) external onlyOwner {
        if (assets.length != feedAddresses.length) revert LengthMismatch();
        for (uint256 i = 0; i < assets.length; i++) {
            _setFeed(assets[i], feedAddresses[i], 0);
        }
    }

    /// @notice Remove a previously registered feed.
    function removeFeed(address asset) external onlyOwner {
        if (asset == address(0)) revert ZeroAddress();
        delete feeds[asset];
        delete feedMaxStaleness[asset];
        emit FeedRemoved(asset);
    }

    /// @notice Update the default maximum allowed staleness window in seconds.
    function setMaxStaleness(uint256 newMaxStaleness) external onlyOwner {
        if (newMaxStaleness == 0) revert InvalidStaleness();
        uint256 previous = maxStaleness;
        maxStaleness = newMaxStaleness;
        emit MaxStalenessUpdated(previous, newMaxStaleness);
    }

    /// @notice Transfer oracle administration to a new owner.
    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        address previous = owner;
        owner = newOwner;
        emit OwnershipTransferred(previous, newOwner);
    }

    /// @notice Returns the effective staleness threshold in seconds for an asset.
    function effectiveMaxStaleness(address asset) public view returns (uint256) {
        uint256 custom = feedMaxStaleness[asset];
        return custom > 0 ? custom : maxStaleness;
    }

    /// @notice Returns the validated, 18-decimal USD price for `asset` (1e18 = $1.00).
    function getPriceE18(address asset) external view override returns (uint256 priceE18) {
        (, priceE18, , , ) = _readValidatedRound(asset);
    }

    /// @notice Returns validated round metadata with `answer` normalized to 18 decimals.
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
        uint256 priceE18;
        (roundId, priceE18, startedAt, updatedAt, answeredInRound) = _readValidatedRound(asset);
        if (priceE18 > uint256(type(int256).max)) revert PriceOverflow(asset, priceE18);
        answer = int256(priceE18);
    }

    function _setFeed(address asset, address feed, uint256 customMaxStaleness) internal {
        if (asset == address(0) || feed == address(0)) revert ZeroAddress();
        uint8 feedDecimals = AggregatorV3Interface(feed).decimals();
        if (feedDecimals > 36) revert InvalidDecimals(feedDecimals);

        feeds[asset] = AggregatorV3Interface(feed);
        feedMaxStaleness[asset] = customMaxStaleness;
        emit FeedSet(asset, feed, feedDecimals, customMaxStaleness);
    }

    function _readValidatedRound(address asset)
        internal
        view
        returns (
            uint80 roundId,
            uint256 priceE18,
            uint256 startedAt,
            uint256 updatedAt,
            uint80 answeredInRound
        )
    {
        AggregatorV3Interface feed = feeds[asset];
        if (address(feed) == address(0)) revert FeedNotSet(asset);

        int256 rawAnswer;
        (roundId, rawAnswer, startedAt, updatedAt, answeredInRound) = feed.latestRoundData();

        if (rawAnswer <= 0) revert InvalidPrice(asset, rawAnswer);
        if (answeredInRound < roundId) revert IncompleteRound(asset, roundId, answeredInRound);

        uint256 allowedAge = effectiveMaxStaleness(asset);
        if (updatedAt == 0 || (block.timestamp > updatedAt && block.timestamp - updatedAt > allowedAge)) {
            revert StalePrice(asset, updatedAt, allowedAge);
        }

        uint8 feedDecimals = feed.decimals();
        priceE18 = _normalizeToE18(uint256(rawAnswer), feedDecimals);
        if (priceE18 == 0) revert InvalidPrice(asset, rawAnswer);
    }

    function _normalizeToE18(uint256 rawPrice, uint8 feedDecimals) internal pure returns (uint256) {
        if (feedDecimals == 18) return rawPrice;
        if (feedDecimals < 18) {
            return rawPrice * (uint256(10) ** uint256(18 - feedDecimals));
        }
        if (feedDecimals > 36) revert InvalidDecimals(feedDecimals);
        return rawPrice / (uint256(10) ** uint256(feedDecimals - 18));
    }
}
