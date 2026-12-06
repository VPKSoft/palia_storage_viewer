import type { IconProp } from "@fortawesome/fontawesome-svg-core";
import { faPen, faTrash, faUserTag } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { Button, Empty, Modal, Popconfirm, Tooltip } from "antd";
import classNames from "classnames";
import * as React from "react";
import { styled } from "styled-components";
import { useAntdToken } from "../../context/AntdThemeContext";
import type { LocalizeFunction } from "../../localization/Localization";
import { deleteCustomCategory, renameCustomCategory, sortCustomCategories } from "../../utilities/app/CustomCategories";
import type { CustomCategory } from "../../utilities/app/Settings";
import type { CommonProps } from "../Types";
import { CategoryNamePopup } from "./CategoryNamePopup";

/**
 * The props for the {@link CustomCategoriesPopup} component.
 */
type CustomCategoriesPopupProps = {
    /** A value indicating whether this popup is visible. */
    visible: boolean;
    /** The custom categories. */
    categories: CustomCategory[];
    /** Called with the updated categories after a rename or delete. */
    onChange: (categories: CustomCategory[]) => void;
    /** Called when the popup is closed. */
    onClose: () => void;
    translate: LocalizeFunction;
} & CommonProps;

/**
 * A popup listing the custom categories, where the user can rename and delete them.
 * @param param0 The component props: {@link CustomCategoriesPopupProps}.
 * @returns A component.
 */
const CustomCategoriesPopupComponent = ({
    className, //
    visible,
    categories,
    onChange,
    onClose,
    translate,
}: CustomCategoriesPopupProps) => {
    const { token } = useAntdToken();
    const [renaming, setRenaming] = React.useState<CustomCategory | null>(null);

    const sorted = React.useMemo(() => sortCustomCategories(categories), [categories]);

    const onRenameOk = React.useCallback(
        (name: string) => {
            if (renaming !== null) {
                onChange(renameCustomCategory(categories, renaming.id, name));
            }
            setRenaming(null);
        },
        [categories, onChange, renaming]
    );

    const onRenameCancel = React.useCallback(() => {
        setRenaming(null);
    }, []);

    return (
        <Modal //
            title={translate("manageCategoriesTitle")}
            open={visible}
            centered
            width={520}
            onCancel={onClose}
            footer={<Button onClick={onClose}>{translate("close")}</Button>}
        >
            <div className={classNames(CustomCategoriesPopup.name, className)}>
                {sorted.length === 0 ? (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={translate("noCustomCategories")} />
                ) : (
                    sorted.map(category => (
                        <div
                            key={category.id}
                            className="CustomCategoriesPopup-row"
                            style={{ borderColor: token.colorBorderSecondary }}
                        >
                            <FontAwesomeIcon icon={faUserTag as IconProp} style={{ color: token.colorPrimary }} />
                            <span className="CustomCategoriesPopup-name">{category.name}</span>
                            <span className="CustomCategoriesPopup-count">
                                {translate("categoryItemCount", undefined, { count: category.items.length })}
                            </span>
                            <Tooltip title={translate("renameCategory")}>
                                <Button
                                    type="text"
                                    icon={<FontAwesomeIcon icon={faPen as IconProp} />}
                                    onClick={() => setRenaming(category)}
                                />
                            </Tooltip>
                            <Popconfirm
                                title={translate("deleteCategory")}
                                description={
                                    // The popup is rendered outside this component, so the width is set inline.
                                    <div style={{ maxWidth: 320 }}>
                                        {translate("deleteCategoryConfirm", undefined, { name: category.name }, false)}
                                    </div>
                                }
                                okText={translate("deleteCategory")}
                                okButtonProps={{ danger: true }}
                                cancelText={translate("cancel")}
                                onConfirm={() => onChange(deleteCustomCategory(categories, category.id))}
                            >
                                <Tooltip title={translate("deleteCategory")}>
                                    <Button type="text" danger icon={<FontAwesomeIcon icon={faTrash as IconProp} />} />
                                </Tooltip>
                            </Popconfirm>
                        </div>
                    ))
                )}
            </div>
            <CategoryNamePopup
                visible={renaming !== null}
                title={translate("renameCategory")}
                initialName={renaming?.name ?? ""}
                categories={categories}
                categoryId={renaming?.id}
                onOk={onRenameOk}
                onCancel={onRenameCancel}
                translate={translate}
            />
        </Modal>
    );
};

const CustomCategoriesPopup = styled(CustomCategoriesPopupComponent)`
    display: flex;
    flex-direction: column;
    max-height: 60vh;
    overflow-y: auto;
    .CustomCategoriesPopup-row {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 4px 0;
        border-bottom: 1px solid;
    }
    .CustomCategoriesPopup-row:last-child {
        border-bottom: none;
    }
    .CustomCategoriesPopup-name {
        flex: 1;
        min-width: 0;
        overflow-wrap: anywhere;
    }
    .CustomCategoriesPopup-count {
        opacity: 0.65;
        white-space: nowrap;
    }
`;

export { CustomCategoriesPopup };
