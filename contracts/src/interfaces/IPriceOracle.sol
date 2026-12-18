// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IPriceOracle {
    function latestRoundData(address asset)
        external
        view
        returns (
            uint80 roundId,
            int256 answer,
            uint256 startedAt,
            uint256 updatedAt,
            uint80 answeredInRound
        );

    function decimals() external view returns (uint8);

    /// @notice Returns asset price in 18-decimal USD (1e18 = $1.00).
    function getPriceE18(address asset) external view returns (uint256);
}
